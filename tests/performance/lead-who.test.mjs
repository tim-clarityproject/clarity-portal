// A lead's name (NEXT.md 8 Dec 12:40, items 1, 3 and 5; cycle 7, h3; migration 138): a lead can be a person, an
// organisation, a role at an organisation, or a person with one word as a name, and every sentence names it right:
// the person's first name only when there is a person, else the organisation's whole name, else the whole title.
// Never the first word of something that isn't a person's name ("Send Mount a quote"). The small-things sweep's
// "no first-word names anywhere" is the last test: nothing in src takes the first word of a lead's name.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leadFirst, leadPerson, leadTitleDefault, leadWhoLine, looksLikePerson, NOT_A_PERSON_WORDS, personFromTitle, splitPerson, withTitle } from '../../src/lib/coach/leadWho.js';
import { whereTitle, coldPlan, newLead, wonPlan } from '../../src/lib/coach/crm.js';
import { leadQuoteWords } from '../../src/lib/coach/leadQuote.js';
import { leadLine } from '../../src/content/pageLines/coach.js';
import { GUEST_WORDS } from '../../src/lib/coach/guestLinkWords.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORGS = [{ id: 'o1', name: 'Mount Sinai Rehab Dept' }];

// The four kinds 12:40 item 5 names, as saved after 138.
const PERSON = { id: 'l1', coach_id: 'c', name: 'Imani Okafor-Reyes', first_name: 'Imani', last_name: 'Okafor-Reyes', job_title: null, organisation: null, organisation_id: null };
const ORG = { id: 'l2', coach_id: 'c', name: 'Mount Sinai Rehab Dept', first_name: null, last_name: null, job_title: null, organisation: 'Mount Sinai Rehab Dept', organisation_id: 'o1' };
const ROLE = { id: 'l3', coach_id: 'c', name: 'Mount Sinai Rehab Dept, Physician', first_name: null, last_name: null, job_title: 'Physician', organisation: 'Mount Sinai Rehab Dept', organisation_id: 'o1' };
const ONE = { id: 'l4', coach_id: 'c', name: 'Oyelaran', first_name: 'Oyelaran', last_name: null, job_title: null, organisation: null, organisation_id: null };
// Tim's own on live (12:35), before he gives it an organisation: a title with no person.
const TIMS = { id: 'l5', coach_id: 'c', name: 'Mount Sinai Rehab Dept Physician', first_name: null, last_name: null, job_title: null, organisation: null, organisation_id: null };

test('each kind is named right in a sentence', () => {
  assert.equal(leadFirst(PERSON, ORGS), 'Imani');
  assert.equal(leadFirst(ORG, ORGS), 'Mount Sinai Rehab Dept');
  assert.equal(leadFirst(ROLE, ORGS), 'Mount Sinai Rehab Dept');
  assert.equal(leadFirst(ONE, ORGS), 'Oyelaran');
  assert.equal(leadFirst(TIMS, ORGS), 'Mount Sinai Rehab Dept Physician');
});

test('every sentence on the lead page reads right for each kind (never "Mount" alone)', () => {
  for (const lead of [PERSON, ORG, ROLE, ONE, TIMS]) {
    const first = leadFirst(lead, ORGS);
    const lines = [
      leadLine({ first }), leadLine({ first, cold: true }), whereTitle(lead, ORGS), leadQuoteWords(lead, 'draft').line, leadQuoteWords(lead, 'accepted').action,
      GUEST_WORDS.noneFor(first), GUEST_WORDS.sendTo(first),
      coldPlan(lead, { reason: 'timing', check: '3' }, { eventId: 'e', todoId: 't', nowIso: '2026-12-08T10:00:00Z', todayKey: '2026-12-08' }).toast || '',
    ];
    for (const l of lines) assert.doesNotMatch(String(l), /\bMount\b(?! Sinai)/, `${lead.name}: ${l}`);
  }
  assert.equal(leadQuoteWords(ROLE, 'accepted').action, 'Make Mount Sinai Rehab Dept a client');
  assert.equal(whereTitle(PERSON, ORGS), 'Where Imani is');
});

test('the line under the title says who, and a role with no name says so', () => {
  assert.equal(leadWhoLine(ROLE, ORGS), 'Physician, name not known yet, at Mount Sinai Rehab Dept');
  assert.equal(leadWhoLine({ ...ORG, first_name: 'Imani', last_name: 'Okafor-Reyes', job_title: 'Physician' }, ORGS), 'Imani Okafor-Reyes, Physician at Mount Sinai Rehab Dept');
  assert.equal(leadWhoLine(PERSON, ORGS), '');
  assert.equal(leadWhoLine(ORG, ORGS), '');
});

test('a name added later switches the words to the first name by itself', () => {
  const named = { ...ROLE, ...splitPerson('Imani Okafor-Reyes') };
  assert.equal(leadFirst(named, ORGS), 'Imani');
  assert.equal(named.name, 'Mount Sinai Rehab Dept, Physician', 'the title stays');
});

test('the title starts as the organisation with the role, else the person, else the role', () => {
  assert.equal(leadTitleDefault({ organisation: 'Mount Sinai Rehab Dept', role: 'Physician' }), 'Mount Sinai Rehab Dept, Physician');
  assert.equal(leadTitleDefault({ organisation: 'Harbour Rowing', firstName: 'Lucy', lastName: 'Fairbairn' }), 'Harbour Rowing');
  assert.equal(leadTitleDefault({ firstName: 'Lucy', lastName: 'Fairbairn' }), 'Lucy Fairbairn');
  assert.equal(leadTitleDefault({ role: 'Physician' }), 'Physician');
});

test('rows from before 138 read their person from a title that is a person’s name', () => {
  const old = { id: 'x', name: 'Saoirse Ní Bhraonáin', organisation: 'Harbour Rowing' };
  assert.equal(leadFirst(old), 'Saoirse');
  assert.equal(leadFirst({ id: 'y', name: 'Mount Sinai Rehab Dept Physician' }), 'Mount Sinai Rehab Dept Physician');
  assert.equal(leadFirst({ id: 'z', name: 'Harbour Rowing', organisation: 'Harbour Rowing' }), 'Harbour Rowing');
  assert.equal(personFromTitle({ name: 'NHS Fife' }), null);
  for (const [n, want] of [['Cher', true], ['Jean-Luc O’Neill', true], ['Team 7', false], ['Physician', false], ['Dubuque Fighting Saints Hockey Club', false]]) assert.equal(looksLikePerson(n), want, n);
});

test('correcting a person’s title corrects the person; an organisation’s title changes alone', () => {
  assert.deepEqual(leadPerson(withTitle({ ...PERSON, name: 'Imani Okafor', last_name: 'Okafor' }, 'Imani Okafor-Reyes')), { first: 'Imani', last: 'Okafor-Reyes', full: 'Imani Okafor-Reyes' });
  const org = withTitle(ROLE, 'Mount Sinai, rehab physician');
  assert.equal(org.first_name, null);
  const before = withTitle({ id: 'q', name: 'Lucy Fairbairn' }, 'Harbour Rowing deal');
  assert.equal(before.first_name, 'Lucy', 'a pre-138 lead keeps the person its old title named');
});

test('a new lead from anywhere carries its person, so the device and 138 agree', () => {
  assert.equal(newLead({ id: 'n', coachId: 'c', name: 'Wren Halloway' }).lead.first_name, 'Wren');
  assert.equal(newLead({ id: 'n', coachId: 'c', name: 'Harbour Rowing', organisation: 'Harbour Rowing' }).lead.first_name, null);
  assert.equal(newLead({ id: 'n', coachId: 'c', name: 'Mount Sinai Rehab Dept', extra: { first_name: 'Imani', last_name: null } }).lead.first_name, 'Imani');
});

test('won: the client record takes the person’s name, never an organisation’s title', () => {
  const stages = [{ id: 's1', name: 'New', position: 0 }, { id: 'w', name: 'Won', position: 9, is_won: true }];
  const named = { ...ROLE, ...splitPerson('Imani Okafor-Reyes'), stage_id: 's1' };
  const plan = wonPlan(named, { stages, profileId: 'p', eventId: 'e', nowIso: '2026-12-08T10:00:00Z', todayKey: '2026-12-08' });
  assert.equal(plan.profile.name, 'Imani Okafor-Reyes');
  assert.match(plan.toast, /^Won\. Imani is now a client/);
});

test('138’s SQL test of a person uses the same words as the app', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/138_lead_person_and_call_booked.sql'), 'utf8');
  const list = sql.slice(sql.indexOf('= any (array['), sql.indexOf('])', sql.indexOf('= any (array[')));
  const words = [...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(words, [...NOT_A_PERSON_WORDS].sort());
});

test('the sweep: nothing in src takes the first word of a lead’s name', () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|jsx)$/.test(e.name)) {
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          if (/\b(firstName|firstOf|personFirst)\(\s*(lead|l|lq\.lead|made\.lead|plan\.lead)\??\.name\b/.test(line)) hits.push(`${path.relative(ROOT, p)}:${i + 1}`);
        });
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  assert.deepEqual(hits, [], 'use leadFirst (src/lib/coach/leadWho.js)');
});

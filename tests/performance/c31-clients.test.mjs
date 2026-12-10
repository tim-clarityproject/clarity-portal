// Cycle 31, helper "clients" (NEXT.md 9 Dec 23:22; BUILD-LIST B373, B374, B380, B385; AUDIT-full-sweep FC22).
// B373: a close planned for the last session names that day as the engagement's end on the close page's header.
// B374: a group with no engagement counts every client member against their own (sessionPeopleRows), and its page
//       never asks what a group session counts against.
// FC22: an automation's to-do fills "[first name]" with the lead's or client's own first name as it is made.
// B380: a withdrawn organisation agreement's sponsor link says it was withdrawn (187's 'withdrawn' state).
// B385: a straight-in save claimed into an account files its commit to-dos (187's tool_link_claim).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { closeLine, sessionPeopleRows } from '../../src/lib/coach/day.js';
import { membersToAdd } from '../../src/lib/coach/groupMembers.js';
import * as crm from '../../src/lib/coach/crm.js';
import { LINK_WORDS } from '../../src/lib/coaching/clientMoney.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B373
test('B373: the close page header uses the planned end, never the old one', () => {
  const e = { name: 'Full-Season Coaching', starts_on: '2026-04-20', ends_on: '2027-04-20' };
  assert.equal(closeLine(e, '2026-12-09'), 'Full-Season Coaching, Mon 20 Apr to Tue 20 Apr 2027');
  assert.equal(closeLine(e, '2026-12-09', '2027-01-06'), 'Full-Season Coaching, Mon 20 Apr to Wed 6 Jan 2027');
  // An engagement with no end yet gets one once a close is planned; nothing planned keeps "from …".
  assert.equal(closeLine({ name: 'Per session', starts_on: '2026-09-01' }, '2026-12-09'), 'Per session, from Tue 1 Sep');
  assert.equal(closeLine({ name: 'Per session', starts_on: '2026-09-01' }, '2026-12-09', '2026-12-16'), 'Per session, Tue 1 Sep to Wed 16 Dec');
  // Anything that isn't a day is ignored.
  assert.equal(closeLine(e, '2026-12-09', 'soon'), 'Full-Season Coaching, Mon 20 Apr to Tue 20 Apr 2027');
  const page = read('src/pages/coach/ClosePage.jsx');
  assert.match(page, /closeLine\(engagement, todayKey, planned\)/);
});

// ---------------------------------------------------------------- B374
test('B374: with no group engagement every client member counts against their own', () => {
  const members = [
    { profile_id: 'nina', counts_against: 'group' },
    { profile_id: 'omar', counts_against: 'own' },
    { profile_id: null, counts_against: 'group' }, // someone new: no engagement of their own to count against
  ];
  const engagements = [{ id: 'e-nina', profile_id: 'nina', status: 'active', created_at: '2026-10-01' }, { id: 'e-omar', profile_id: 'omar', status: 'active', created_at: '2026-10-02' }];
  // With a group engagement, only 'own' members are named (as before).
  assert.deepEqual(sessionPeopleRows('s1', members, engagements).map((r) => [r.profile_id, r.engagement_id]), [['omar', 'e-omar']]);
  // Without one, nobody points at an engagement that isn't there: both clients count against their own.
  assert.deepEqual(sessionPeopleRows('s1', members, engagements, { groupEngaged: false }).map((r) => [r.profile_id, r.engagement_id]), [['nina', 'e-nina'], ['omar', 'e-omar']]);
  // Add members on a group with no engagement saves the clients as their own (the page passes 'own').
  let n = 0;
  const made = membersToAdd({ picked: ['nina'], counts: 'own', clients: [{ id: 'nina', name: 'Nina Castellane', email: 'nina@example.invalid' }], members: [], groupId: 'g', newId: () => `m${(n += 1)}` });
  assert.equal(made.rows[0].counts_against, 'own');
  const page = read('src/pages/coach/GroupPage.jsx');
  assert.match(page, /counts: engagement \? f\.counts : 'own'/);
  assert.match(page, /pickedClients > 0 && engagement && <div className="cc-field"><InlineChoice label="A group session counts against"/);
  assert.match(page, /m\.profile_id && engagement && <TextLink/);
  assert.match(read('src/lib/coach/sessionActions.js'), /groupEngaged: Boolean\(session\.engagement_id\)/);
});

// ---------------------------------------------------------------- FC22
test('FC22: "[first name]" is filled with the person\'s own first name', () => {
  assert.equal(crm.fillTodoNames('Send [first name] the proposal', 'Callum Reid'), 'Send Callum the proposal');
  assert.equal(crm.fillTodoNames('Call [First Name] and [first_name]', 'Saoirse Ní Bhraonáin'), 'Call Saoirse and Saoirse');
  assert.equal(crm.fillTodoNames('Send [name] the cohort dates 📅', 'Lucy Fairbairn'), 'Send Lucy Fairbairn the cohort dates 📅');
  assert.equal(crm.fillTodoNames('Thank [full name]', 'Ethan Brooks'), 'Thank Ethan Brooks');
  assert.equal(crm.fillTodoNames('Send [first name] the proposal', ''), 'Send them the proposal');
  assert.equal(crm.fillTodoNames('Follow up on the proposal', 'Callum Reid'), 'Follow up on the proposal');
  assert.doesNotMatch(crm.fillTodoNames('[first name] [name] [firstname]', null), /\[/);
});

test('FC22: an automation\'s to-do names the lead, or the client when coaching ends', () => {
  const stages = [{ id: 's-new', name: 'New', position: 0 }, { id: 's-dec', name: 'Deciding', position: 3 }];
  const lead = { id: 'callum', coach_id: 'me', name: 'Callum Reid', stage_id: 's-dec', status: 'open' };
  let n = 0;
  const ctx = (automations) => ({ automations, leads: [lead], stages, coachId: 'me', newId: () => `id${(n += 1)}`, nowIso: '2026-12-09T10:00:00Z', todayKey: '2026-12-09' });
  const a = { id: 'a1', coach_id: 'me', trigger: 'lead_stage', trigger_stage_id: 's-dec', action: 'todo', todo_title: 'Send [first name] the cohort dates 📅', todo_days: 1, active: true, position: 0 };
  const steps = crm.automationSteps(crm.stageEvent(lead, 's-dec', 'mv'), ctx([a]));
  assert.equal(steps.length, 1);
  assert.equal(steps[0].todo.title, 'Send Callum the cohort dates 📅');
  const ended = { ...a, id: 'a2', trigger: 'coaching_ended', trigger_stage_id: null, todo_title: 'Ask [first name] for a testimonial' };
  const after = crm.automationSteps(crm.endedEvent({ id: 'p1', name: 'Ruth Ellison', ended_on: '2026-12-09' }), ctx([ended]));
  assert.equal(after[0].todo.title, 'Ask Ruth for a testimonial');
  // The editor's read-back keeps the pattern: it describes the rule, not one person.
  assert.match(crm.automationSentence(a, { stages }), /“Send \[first name\] the cohort dates 📅”/);
});

// ---------------------------------------------------------------- B380
test('B380: a withdrawn sponsor link says it was withdrawn, in B303\'s words', () => {
  assert.equal(LINK_WORDS.sponsorWithdrawn('Alex'), 'Alex withdrew this agreement, so it can’t be signed. Ask Alex if you have any questions.');
  assert.equal(LINK_WORDS.sponsorWithdrawn(''), 'Your coach withdrew this agreement, so it can’t be signed. Ask your coach if you have any questions.');
  assert.match(read('src/pages/agreementLink/SponsorSign.jsx'), /link\.state === 'withdrawn'\) return <LinkMessage title=\{SPONSOR_TITLE\} line=\{LINK_WORDS\.sponsorWithdrawn\(coachFirst\)\}/);
  const m = read('supabase/migrations/187_claim_files_commits.sql');
  assert.match(m, /if l\.a_status = 'cancelled' and l\.v_status = 'sent' then\s+return jsonb_build_object\('state', 'withdrawn', 'coach_first'/);
});

// ---------------------------------------------------------------- B385
test('B385: 187\'s claim files the commits as the guest claim does, once, and records itself', () => {
  const m = read('supabase/migrations/187_claim_files_commits.sql');
  assert.match(m, /perform public\._guest_claim_steps\(v_user, v_ids\);/);
  assert.match(m, /v_ids := v_ids \|\| v_id;/);
  // Never for a Health Check: the id is added only in the tools' branch.
  const hc = m.slice(m.indexOf("if s.tool = 'health-check' then"), m.indexOf('    else\n'));
  assert.doesNotMatch(hc, /v_ids/);
  // The page's line counts steps from claimed tool-link work too (150's guest_claim_steps_filed, made again).
  assert.match(m, /or exists \(select 1 from public\.tool_link_saves s where s\.claimed_by = t\.user_id and s\.claimed_decision = d\.id\)/);
  assert.match(read('src/App.jsx'), /claimToolLinkSaves\(claimFor\)\.then\(\(n\) => \{\s+if \(n <= 0\) return;\s+claimStepsFiled\(\)/);
  assert.match(m, /select public\.record_migration\(187, '187_claim_files_commits'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /187_claim_files_commits/);
  assert.match(read('docs/rules/go-live.md'), /187_claim_files_commits/);
});

// Cycle 8, coachb: the leads and organisations answers (NEXT.md 8 Dec 14:22 §2 h9 and §3; 19:24 §4 h3).
//   1. "New agreement" from a lead: the person stays a lead until they sign, then becomes a client (HubSpot's deal
//      stages): the agreement rides on 136's quote record, the lead's page says where it stands, and 148's
//      agreements_lead_won makes them a client at the signing (its SQL test: supabase/148_..._test.sql).
//   2. Adding a person in a lead's "Who?" makes a contact (Pipedrive; Contacts is one list).
//   3. Undoing a lead's deletion puts everything back, its to-dos' link to it included.
//   4. Typed "Organisation" names: a pick from Contacts' organisations with "Add ‘…’"; names typed before are offered
//      once, never made into records by themselves.
//   5. B53's migration for one round: 148's coach_opening, asked by the opening on a device that doesn't know the role.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/c8-leads.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leadQuoteState, leadQuoteWords } from '../../src/lib/coach/leadQuote.js';
import { contactFromWho } from '../../src/lib/coach/leadWho.js';
import { CONTACT_ADDED, leadDeletePlan } from '../../src/lib/coach/crm.js';
import { typedAddWords, typedMatches, typedOrgNames } from '../../src/lib/coach/orgTypedNames.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ------------------------------------------------------------------ 1
const lead = { id: 'L1', name: 'Amelia Thornbury', first_name: 'Amelia', last_name: 'Thornbury', quote_profile_id: 'P2', won_at: null, won_profile_id: null, merged_into: null };

test('New agreement from a lead: an agreement with no quote reads as an agreement, and signing is what makes a client', () => {
  const draft = leadQuoteState({ lead, agreements: [{ id: 'A1', profile_id: 'P2', status: 'draft', created_at: '2026-12-08T09:00:00Z' }] });
  assert.equal(draft.kind, 'agreement');
  assert.equal(draft.state, 'draft');
  assert.deepEqual(leadQuoteWords(lead, 'draft', 'agreement'), { line: 'Your agreement for Amelia isn\'t sent yet.', action: null });
  const sent = leadQuoteState({ lead, agreements: [{ id: 'A1', profile_id: 'P2', status: 'sent', created_at: '2026-12-08T09:00:00Z' }] });
  assert.equal(sent.state, 'sent');
  assert.deepEqual(leadQuoteWords(lead, 'sent', 'agreement'), { line: 'Amelia hasn\'t signed yet. Signing makes them a client.', action: null });
  const signed = leadQuoteState({ lead, agreements: [{ id: 'A1', profile_id: 'P2', status: 'signed', created_at: '2026-12-08T09:00:00Z' }] });
  assert.equal(signed.state, 'accepted', 'before 148 runs, the lead page offers Make Amelia a client');
  assert.equal(leadQuoteWords(lead, 'accepted', 'agreement').action, 'Make Amelia a client');
  // once 148 has won the lead, it's no longer open: nothing more on the lead's page
  assert.equal(leadQuoteState({ lead: { ...lead, won_at: '2026-12-09T10:00:00Z', won_profile_id: 'P2' }, agreements: [{ id: 'A1', profile_id: 'P2', status: 'signed' }] }).state, 'none');
});

test('a quote (made as one, or with its quote row) still reads as a quote', () => {
  const agreements = [{ id: 'A1', profile_id: 'P2', status: 'draft', created_at: '2026-12-08T09:00:00Z' }];
  assert.equal(leadQuoteState({ lead, agreements, versions: [{ agreement_id: 'A1', send_as: 'quote' }] }).kind, 'quote');
  assert.equal(leadQuoteState({ lead, agreements, quotes: [{ agreement_id: 'A1', status: 'sent', created_at: '2026-12-08T09:05:00Z' }] }).state, 'sent');
});

test('the pages: New agreement takes the quote record\'s path without &as=quote; 148 wins the lead at the signing', () => {
  const start = read('src/pages/coach/agreements/AgreementStart.jsx');
  assert.match(start, /<LeadQuote lead=\{lead\} first=\{first\} asQuote=\{asQuote\} \/>/);
  assert.match(start, /\$\{asQuote \? '&as=quote' : ''\}/);
  const page = read('src/pages/coach/LeadPage.jsx');
  assert.match(page, /leadQuoteWords\(lead, lq\.state, lq\.kind\)/);
  const mig = read('supabase/migrations/148_opening_round_and_lead_signs.sql');
  assert.match(mig, /create trigger agreements_lead_won after insert or update of status on public\.agreements/);
  assert.match(mig, /where quote_profile_id = new\.profile_id and coach_id = new\.coach_id and won_at is null/);
  assert.match(mig, /select public\.record_migration\(148, '148_opening_round_and_lead_signs'\);\s*$/);
});

// ------------------------------------------------------------------ 2
test('a person added in Who? becomes a contact, named, with their role, email and organisation', () => {
  assert.deepEqual(contactFromWho({ id: 'N1', coachId: 'C1', first: ' Rafe ', last: 'Okonkwo', role: 'Head of people', email: 'Rafe@Example.invalid', organisation: 'Harbour Rowing', organisationId: 'O1', todayKey: '2026-12-09' }), {
    id: 'N1', coach_id: 'C1', name: 'Rafe Okonkwo', role: 'Head of people', email: 'rafe@example.invalid', organisation: 'Harbour Rowing', organisation_id: 'O1', added_on: '2026-12-09',
  });
  assert.equal(contactFromWho({ id: 'N1', coachId: 'C1', role: 'Their head of people' }), null, 'a role alone is nobody to keep in touch with yet');
  assert.equal(CONTACT_ADDED('Rafe Okonkwo'), 'Rafe Okonkwo is in your contacts too.');
  const panel = read('src/pages/coach/LeadPanels.jsx');
  assert.match(panel, /newPerson: f\.adding && !f\.person && \(clean\(f\.first\) \|\| clean\(f\.last\)\)/);
  const parts = read('src/pages/coach/leadParts.jsx');
  assert.match(parts, /const contact = isOwner && typed\.newPerson && !made\.lead\.network_person_id/);
  assert.match(parts, /network_person_id: contact\.id/);
  assert.match(parts, /if \(contact\) await removeNetworkPerson\(userId, contact\.id\)/, 'Undo takes the contact away too');
});

// ------------------------------------------------------------------ 3
test('a lead\'s deletion: Undo puts back the lead, its timeline, its to-dos\' link, deals, runs and bookings', () => {
  const rows = {
    coach_lead_events: [{ id: 'E1', lead_id: 'L1' }, { id: 'E9', lead_id: 'L9' }],
    coach_automation_runs: [{ id: 'R1', lead_id: 'L1' }],
    coach_todos: [{ id: 'T1', lead_id: 'L1', title: 'Send Amelia the proposal' }, { id: 'T9', lead_id: null, title: 'Other' }],
    organisation_deals: [{ id: 'D1', lead_id: 'L1' }],
    coach_bookings: [{ id: 'B1', lead_id: 'L1' }],
  };
  const plan = leadDeletePlan(lead, (t) => rows[t] || []);
  assert.deepEqual(plan.forget.map(([t, r]) => `${t}:${r.id}`), ['coach_lead_events:E1', 'coach_automation_runs:R1']);
  assert.deepEqual(plan.unlinked.map(([t, r]) => [t, r.id, r.lead_id]), [['organisation_deals', 'D1', null]], 'a to-do keeps its bare id on the device');
  assert.deepEqual(plan.restore.map(([t, r]) => `${t}:${r.id}`), ['coach_leads:L1', 'coach_lead_events:E1', 'coach_todos:T1', 'organisation_deals:D1']);
  assert.equal(plan.restore.find(([t]) => t === 'coach_todos')[1].lead_id, 'L1', 'the to-do goes back linked to its lead');
  assert.deepEqual(plan.runs.map(([, r]) => r.id), ['R1']);
  assert.deepEqual(plan.bookings, ['B1']);
  const parts = read('src/pages/coach/leadParts.jsx');
  assert.match(parts, /const plan = leadDeletePlan\(lead, rowsFor\);/);
  assert.match(parts, /supabase\.from\(t\)\.select\('\*'\)\.eq\('lead_id', lead\.id\)/, 'what the device has not read yet is read from the database');
  assert.match(parts, /await saveRows\(userId, plan\.restore\)/);
  assert.match(parts, /supabase\.rpc\('coach_lead_relink', \{ p_lead: lead\.id, p_bookings: plan\.bookings \}\)/);
});

// ------------------------------------------------------------------ 4
test('names typed before organisations were records: once each, never a record\'s name, most used first', () => {
  const organisations = [{ id: 'O1', name: 'Tessaline Partners' }];
  const rows = [
    { organisation: 'Harbour Rowing', organisation_id: null }, { organisation: ' harbour  rowing', organisation_id: null },
    { organisation: 'Calder Wolfe Racing', organisation_id: null }, { organisation: 'tessaline partners', organisation_id: null },
    { organisation: 'Linked one', organisation_id: 'O7' }, { organisation: '', organisation_id: null },
  ];
  const names = typedOrgNames(rows, organisations);
  assert.deepEqual(names, [{ name: 'Harbour Rowing', count: 2 }, { name: 'Calder Wolfe Racing', count: 1 }]);
  assert.deepEqual(typedMatches(names, 'harb').map((n) => n.name), ['Harbour Rowing']);
  assert.deepEqual(typedAddWords(names[0]), { label: 'Add ‘Harbour Rowing’', sub: 'Typed before, not an organisation yet' });
});

test('the pick offers typed names as "Add ‘…’" and makes the record only when picked; Contacts and Edit details use it', () => {
  const pick = read('src/pages/coach/OrganisationPick.jsx');
  assert.match(pick, /\.\.\.earlier\.map\(\(n\) => \(\{ key: `typed:\$\{n\.name\.toLowerCase\(\)\}`, \.\.\.typedAddWords\(n\), pick: \{ newName: n\.name \} \}\)\)/);
  assert.match(pick, /!exact && !sameAsEarlier/, 'a typed name offered once, never twice');
  const table = read('src/pages/coach/NetworkTable.jsx');
  assert.match(table, /c\.key === 'organisation' && !archived/);
  assert.match(table, /<OrgCell label=\{`Organisation for \$\{p\.name\}`\}/);
  assert.doesNotMatch(table, /typedOrgNames[\s\S]{0,400}saveRow\(userId, 'organisations'[\s\S]{0,40}useMemo/, 'no record is made while listing');
  const edit = read('src/pages/coach/LeadPanels.jsx');
  assert.match(edit, /\? <OrganisationPick label="Organisation" organisations=\{organisations\} canAdd typedNames=\{typedNames\}/);
});

// ------------------------------------------------------------------ 5
test('B53: on a device that doesn\'t know the role, the opening asks 148\'s coach_opening, falling back before 148', () => {
  const early = read('src/lib/coach/earlyScreen.js');
  assert.match(early, /supabase\.rpc\('coach_opening', args\)/);
  assert.match(early, /: recently\(OPENING_NOT_YET_KEY\) \? afterRole\(\)\s*: openingRead\(ask\)\.then\(\(got\) => got \|\| afterRole\(\)\)/);
  assert.match(early, /if \(!coach \|\| !coach\.active \|\| coach\.role === 'partner'\) return \{ data: null, error: null \};/, 'a partner is never asked for the screen');
  const mig = read('supabase/migrations/148_opening_round_and_lead_signs.sql');
  assert.match(mig, /create or replace function public\.coach_opening\(/);
  assert.match(mig, /security invoker/);
  assert.match(read('src/lib/readShare.js'), /'session_notices_ready', 'coach_opening'\]\);/, 'a read-only function: the opening looks sent beside it are never asked twice');
});

// F17.2 (cycle 5, r1): Add a client held to its best tools' steps (Pipedrive's Add person with Google Calendar's time
// zone search; Stripe's subscription and DocuSign's send from a template for the coaching). What was cut, and kept:
//   - Add a client opens the set-up itself (no Quick add, then "Add their details too", first);
//   - the time zone and Frequent traveller sit on the first step with the name, and Enter adds the client;
//   - who pays, the engagement and how they're invoiced are one step (no Next that only moves on);
//   - what's known is picked already and visibly: the usual length an hour, their phone from their mobile, the
//     currency from the payer's place as the payer changes, a fixed period's 3, 6 or 12 months in one tap;
//   - Sign and send starts as the coach's full name typed (DocuSign's Adopt your signature) when nothing is saved.
// Also B80 (a two-word first name greeted whole) and B88 (an organisation's billing email never asked twice).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endAfterMonths, RUN_MONTHS } from '../../src/lib/coach/engagementForm.js';
import { greetFirstName, greeting, healthCheckLinkEmail } from '../../src/lib/email/emails.js';
import { profileForm } from '../../src/lib/agreements/duringAgreement.js';
import { BEST } from '../scenarios/benchmarks.mjs';

const src = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const panels = src('pages/coach/ClientPanels.jsx');
const panel = panels.slice(panels.indexOf('export const SETUP_STEPS'), panels.indexOf('// ---------------------------------------------------------------- Add team'));

test('the set-up is two steps: who they are (where included), then their coaching', () => {
  assert.match(panel, /\{ key: 'who', title: 'Who are they\?' \},\s*\{ key: 'coaching', title: 'Their coaching' \},\s*\]/);
  const who = panel.slice(panel.indexOf('{step === 0 && ('), panel.indexOf("{k === 'coaching' && eng && ("));
  assert.ok(who.indexOf('data-field="name"') < who.indexOf('data-field="email"') && who.indexOf('data-field="email"') < who.indexOf('data-field="zone"'), 'name, email, then the zone');
  assert.match(who, /<ZoneSearch label="Time zone"/);
  assert.match(who, /data-field="traveller"/);
  const coaching = panel.slice(panel.indexOf("{k === 'coaching' && eng && ("));
  assert.ok(coaching.indexOf('<FundingFields') < coaching.indexOf('<KindFields') && coaching.indexOf('<KindFields') < coaching.indexOf('<InvoicingFields'), 'who pays, the kind, then invoicing');
  assert.doesNotMatch(panel, /data-action="next"|k === 'where'/, 'no step that only moves on');
});

test('the client is saved at the first step with where they are; Enter adds them', () => {
  assert.match(panel, /time_zone: f\.zone \|\| null, \.\.\.\(f\.zone && f\.zonePlace \? \{ time_zone_place: f\.zonePlace \} : \{\}\), frequent_traveller: Boolean\(f\.zone\) && f\.traveller/);
  assert.match(panel, /e\.key !== 'Enter'/);
  assert.match(panel, /onKeyDown=\{onKeyDown\}/);
  // B31 kept: the organisation made for where they work takes their zone.
  assert.match(panel, /if \(madeOrg && f\.zone\) Object\.assign\(madeOrg, \{ time_zone: f\.zone/);
});

test('Add a client opens the set-up straight away (no Quick add first)', () => {
  const clients = src('pages/coach/Clients.jsx');
  assert.match(clients, /<AddLink label="Add a client" haspopup="dialog" onClick=\{\(\) => setPanel\('add'\)\} \/>/);
  assert.doesNotMatch(clients, /<QuickAdd|cc-add-client|quickMore/);
});

test('what is known is picked already: an hour, their mobile by phone, the payer\'s currency as it changes', () => {
  assert.match(panels, /export const SETUP_MINUTES = 60;/);
  assert.match(panel, /setEng\(\{ \.\.\.draftFrom\(null\), minutes: SETUP_MINUTES \}\)/);
  assert.match(panel, /phone=\{saved\?\.mobile \|\| ''\}/);
  const parts = src('pages/coach/engagementParts.jsx');
  assert.match(parts, /v === 'phone' \? phone : ''/);
  assert.match(panel, /if \(!eng \|\| !saved \|\| eng\.currencyPicked\) return;\s*const c = payerOf\(eng, saved, newOrg\);/);
});

test('a fixed period runs 3, 6 or 12 months in one tap, the end worked out from the start', () => {
  assert.deepEqual([...RUN_MONTHS], [3, 6, 12]);
  assert.equal(endAfterMonths('2026-12-08', 6), '2027-06-08');
  assert.equal(endAfterMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(endAfterMonths('2026-12-08', 12), '2027-12-08');
  assert.equal(endAfterMonths('', 3), null);
  assert.match(src('pages/coach/engagementParts.jsx'), /data-field="runs"/);
});

test('Sign and send starts as the coach\'s full name typed when no signature is saved (DocuSign\'s Adopt)', () => {
  assert.match(src('pages/coach/agreements/SignSend.jsx'), /if \(saved === null\) setMode\(String\(coach\?\.full_name \|\| ''\)\.trim\(\)\.length >= 3 \? 'typed' : 'draw'\)/);
});

test('the step count the best tools set for the add is the one the panel can now meet', () => {
  // A client paying for themselves, name, email and zone: Add a client, the name, the email, the place typed and
  // picked, Add client = 6, as Pipedrive's 3 + email 1 + Google Calendar's zone 2.
  const b = BEST.add;
  assert.equal(b.base + b.email + b.zone, 6);
});

test('B80: a first name typed as a first name is greeted whole', () => {
  assert.equal(greetFirstName('Ana Lúcia'), 'Hi Ana Lúcia,');
  assert.equal(greetFirstName('  Mary   Kate '), 'Hi Mary Kate,');
  assert.equal(greetFirstName(''), 'Hello,');
  assert.equal(greeting('Sam Carter'), 'Hi Sam,', 'a full name is still greeted by its first word');
  const doc = healthCheckLinkEmail({ firstName: 'Ana Lúcia', coachFirst: 'Alex', link: 'https://example.com/x', code: 'K7MPQ2' });
  assert.equal(doc.blocks[0].text, 'Hi Ana Lúcia,');
});

test('B88: the billing page starts from the billing email the organisation was given, never asking twice', () => {
  const org = { id: 'o1', name: 'Iowa Rowing Association', billing_email: 'accounts@iowarowing.example.org', address: '1 River Rd' };
  assert.equal(profileForm(null, org).email, 'accounts@iowarowing.example.org');
  assert.equal(profileForm({ invoices_email: null, legal_name: 'IRA' }, org).email, 'accounts@iowarowing.example.org');
  assert.equal(profileForm({ invoices_email: '', legal_name: 'IRA' }, org).email, 'accounts@iowarowing.example.org');
  assert.equal(profileForm({ invoices_email: 'ap@ira.example.org' }, org).email, 'ap@ira.example.org');
  assert.match(src('pages/coach/orgBilling/OrgBilling.jsx'), /email: f\.email \|\| from\.email/);
  assert.match(src('pages/coach/agreements/Builder.jsx'), /invoicesEmail: prof\?\.invoices_email \|\| o\.billing_email \|\| t\.invoicesEmail/);
});

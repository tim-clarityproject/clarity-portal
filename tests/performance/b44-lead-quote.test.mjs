// B44 (cycle 6, h9 item 7; NEXT.md 8 Dec 04:25 answer 11; HubSpot): a lead stays a lead when sent a quote, and
// accepting the quote offers "Make [name] a client". The rules in src/lib/coach/leadQuote.js, the where-it-opens rule
// in events.js, Mark as won joining the quote's record (crm.js's wonPlan), and the pages wired to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agreementHome, builderTitle, leadQuoteState, leadQuoteWords, quoteLeadOf, quoteOnlyProfiles, quoteProfileFor, wonFromQuoteToast } from '../../src/lib/coach/leadQuote.js';
import { eventTarget } from '../../src/lib/coach/events.js';
import { wonPlan } from '../../src/lib/coach/crm.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const lead = { id: 'L1', coach_id: 'C1', name: 'Amelia Thornbury', email: 'amelia@example.invalid', quote_profile_id: 'P1', won_at: null, won_profile_id: null, merged_into: null };

test('a lead\'s quote record is not yet a client; a won, merged or quote-less lead hides nothing', () => {
  assert.deepEqual([...quoteOnlyProfiles([lead])], ['P1']);
  assert.equal(quoteOnlyProfiles([{ ...lead, won_at: '2026-12-08T10:00:00Z', won_profile_id: 'P1' }]).size, 0);
  assert.equal(quoteOnlyProfiles([{ ...lead, merged_into: 'L2' }]).size, 0);
  assert.equal(quoteOnlyProfiles([{ ...lead, quote_profile_id: null }]).size, 0);
  assert.equal(quoteLeadOf([lead], 'P1')?.id, 'L1');
  assert.equal(quoteLeadOf([lead], 'P2'), null);
});

test('the quote record is the lead\'s own details, the shape Mark as won makes', () => {
  const p = quoteProfileFor({ ...lead, job_title: 'COO', time_zone: 'America/Chicago' }, { id: 'P9', userId: 'U1' });
  assert.equal(p.id, 'P9');
  assert.equal(p.name, 'Amelia Thornbury');
  assert.equal(p.email, 'amelia@example.invalid');
  assert.equal(p.time_zone, 'America/Chicago');
  assert.equal(p.status, 'active');
  assert.equal(p.created_by, 'U1');
});

test('the builder and its pages lead back to the lead while the lead is open', () => {
  assert.equal(agreementHome({ profile_id: 'P1' }, [lead]), '/coach/leads/L1');
  assert.equal(agreementHome({ profile_id: 'P1' }, [{ ...lead, won_at: 'x', won_profile_id: 'P1' }]), '/coach/clients/P1');
  assert.equal(agreementHome({ organisation_id: 'O1' }, [lead]), '/coach/organisations/O1');
});

test('a quote is titled as a quote, never "New agreement"', () => {
  assert.equal(builderTitle({ asQuote: true }), 'New quote');
  assert.equal(builderTitle({ asQuote: false }), 'New agreement');
  assert.equal(builderTitle({ version: 2, asQuote: true }), 'Version 2');
});

test('where the lead\'s quote stands, and the lead page\'s words', () => {
  const agreements = [{ id: 'A1', profile_id: 'P1', status: 'draft', created_at: '2026-12-08T09:00:00Z' }];
  assert.equal(leadQuoteState({ lead, agreements, quotes: [] }).state, 'draft');
  assert.equal(leadQuoteState({ lead, agreements, quotes: [{ agreement_id: 'A1', status: 'sent', created_at: '2026-12-08T09:05:00Z' }] }).state, 'sent');
  const acc = leadQuoteState({ lead, agreements, quotes: [{ agreement_id: 'A1', status: 'accepted', created_at: '2026-12-08T09:05:00Z' }] });
  assert.equal(acc.state, 'accepted');
  assert.equal(acc.agreement.id, 'A1');
  assert.equal(leadQuoteState({ lead, agreements: [{ ...agreements[0], status: 'signed' }], quotes: [] }).state, 'accepted');
  assert.equal(leadQuoteState({ lead: { ...lead, quote_profile_id: null }, agreements, quotes: [] }).state, 'none');
  assert.deepEqual(leadQuoteWords(lead, 'accepted'), { line: 'Amelia accepted your quote.', action: 'Make Amelia a client' });
  assert.equal(leadQuoteWords(lead, 'sent').action, null);
  assert.equal(leadQuoteWords(lead, 'none').line, null);
});

test('Make [name] a client joins the quote\'s record: nothing new is made, and the toast says nothing of a new agreement', () => {
  const plan = wonPlan(lead, { stages: [{ id: 'S9', is_won: true }], profileId: 'NEW', eventId: 'E1', nowIso: '2026-12-08T10:00:00Z', todayKey: '2026-12-08', existingProfile: { id: 'P1' } });
  assert.equal(plan.profile, null);
  assert.equal(plan.lead.won_profile_id, 'P1');
  assert.equal(wonFromQuoteToast(lead), 'Won. Amelia is now a client.');
});

test('an alert about the lead\'s agreement opens the lead; any other opens the agreement', () => {
  const agreements = [{ id: 'A1', profile_id: 'P1' }, { id: 'A2', profile_id: 'P2' }];
  assert.deepEqual(eventTarget({ item_kind: 'agreement', item_id: 'A1' }, { agreements, leads: [lead] }), { to: '/coach/leads/L1' });
  assert.deepEqual(eventTarget({ item_kind: 'agreement', item_id: 'A2' }, { agreements, leads: [lead] }), { to: '/coach/agreements/A2' });
  assert.deepEqual(eventTarget({ item_kind: 'quote', item_id: 'A9' }), { to: '/coach/agreements/A9' });
});

test('the pages are wired: Send a quote keeps the lead, Clients leaves the record out, the client page opens the lead', () => {
  const start = read('src/pages/coach/agreements/AgreementStart.jsx');
  assert.match(start, /<LeadQuote lead=\{lead\} first=\{first\} asQuote=\{asQuote\} \/>/, 'a quote and New agreement alike keep the lead (cycle 8)');
  assert.match(start, /quote_profile_id: profile\.id/);
  assert.match(start, /coach136Ready\(\)/);
  assert.match(read('src/pages/coach/clientData.js'), /quoteOnlyProfiles\(leads\)/);
  assert.match(read('src/pages/coach/ClientPage.jsx'), /quoteLeadOf\(portal\.leads, id\)/);
  assert.match(read('src/pages/coach/leadParts.jsx'), /lead\.quote_profile_id \? clients\.find/);
  const page = read('src/pages/coach/LeadPage.jsx');
  assert.match(page, /leadQuoteState\(/);
  assert.match(page, /onClick=\{makeClient\}/);
  const builder = read('src/pages/coach/agreements/Builder.jsx');
  assert.doesNotMatch(builder, /: 'New agreement'\}/);
  assert.match(builder, /quoteOnly=/);
  assert.match(read('src/lib/coach/store.js'), /COLUMNS_136 = \{ coach_leads: \['quote_profile_id'\] \}/);
  const mig = read('supabase/migrations/136_lead_quote.sql');
  assert.match(mig, /add column if not exists quote_profile_id/);
  assert.match(mig, /select public\.record_migration\(136, '136_lead_quote'\);\s*$/);
});

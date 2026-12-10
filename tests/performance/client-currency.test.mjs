// NEXT.md 10 Dec 02:22, answer 3 (cycle 32; Stripe sets a customer's currency once, with their first invoice): New
// invoice to a client who pays for themselves opens in the client's own saved currency, then their engagement's or
// agreement's, then their last invoice's, then the one where they are (currencyOfPlace); it is said on one line,
// "Currency: CAD · Edit" (Tim wrote "Change"; rule 29am's opener is Edit), a pick by hand wins, and the first invoice
// sent to them saves its currency to the client (189). The browser half is tests/coach/c32-client-currency.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { currencyChoice } from '../../src/lib/billing/invoiceCurrency.js';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { typedInvoiceLines } from '../../src/lib/coach/financeData.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const P = 'p-ines';
const who = { kind: 'person', id: P };
const toronto = { id: P, name: 'Ines Okonkwo-Hale', time_zone: 'America/Toronto' };

test('a self-paying client with nothing on record: the currency where they are (Toronto, Canadian dollars)', () => {
  assert.equal(currencyChoice(who, { clients: [toronto] }).currency, 'CAD');
  assert.equal(currencyChoice(who, { clients: [toronto] }).from, 'place');
});

test('their last invoice\'s currency comes before the place', () => {
  const invoices = [
    { id: 'i1', profile_id: P, currency: 'USD', status: 'sent', sent_at: '2026-11-01T10:00:00Z' },
    { id: 'i2', profile_id: P, currency: 'EUR', status: 'paid', sent_at: '2026-12-01T10:00:00Z' },
    { id: 'i3', profile_id: P, currency: 'AED', status: 'void', sent_at: '2026-12-05T10:00:00Z' },
    { id: 'i4', profile_id: P, organisation_id: 'o1', settles_to: 'organisation', currency: 'AUD', status: 'sent', sent_at: '2026-12-06T10:00:00Z' },
  ];
  const c = currencyChoice(who, { clients: [toronto], invoices });
  assert.deepEqual([c.currency, c.from], ['EUR', 'billing'], 'the newest one to them, never a voided one or one an organisation settles');
});

test('the client\'s own saved currency comes first, before an engagement, an agreement or the last invoice', () => {
  const c = currencyChoice(who, {
    clients: [{ ...toronto, currency: 'GBP' }],
    engagements: [{ id: 'e1', profile_id: P, currency: 'USD', status: 'active', created_at: '2026-12-01' }],
    invoices: [{ id: 'i1', profile_id: P, currency: 'EUR', status: 'sent', sent_at: '2026-12-01T10:00:00Z' }],
  });
  assert.equal(c.currency, 'GBP');
  // With nothing saved, the engagement's still leads (SC1's order), then the last invoice's.
  assert.equal(currencyChoice(who, { clients: [toronto], engagements: [{ id: 'e1', profile_id: P, currency: 'USD', status: 'active', created_at: '2026-12-01' }], invoices: [{ id: 'i1', profile_id: P, currency: 'EUR', status: 'sent' }] }).currency, 'USD');
});

test('New invoice says the currency on one line, "Currency: Canadian dollars (CAD), as … · Edit" (B441 over B425), and a pick by hand wins', () => {
  const src = read('src/pages/coach/financeParts.jsx');
  assert.match(src, /<CurrencyEdit oneLine why=\{form\.currencyPicked \? null : form\.currencyWhy\} currency=\{form\.currency\}/);
  assert.match(src, /currencyPicked: true/);
  const part = read('src/pages/coach/engagementParts.jsx');
  assert.match(part, /<span data-line="currency-shown" data-code=\{currency\}>\{currencyLineWords\(currency, why\)\}<\/span>/);
  assert.match(part, />Edit<\/TextLink>/);
});

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const PROFILE = '33333333-3333-4333-8333-333333333333';

test('the first invoice sent to a self-paying client saves its currency to them; a later one never changes it', async () => {
  const now = new Date('2026-12-10T10:00:00Z');
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' }],
    client_profiles: [{ id: PROFILE, coach_id: OWNER.id, name: 'Ines Okonkwo-Hale', email: 'ines@example.invalid', time_zone: 'America/Toronto', merged_into: null, organisation_id: null, sector: 'Business', currency: null }],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.getTime() });
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now, env, send: async () => 'sent' });
  const ask = (cur, send = true) => askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'Coaching in December', currency: cur, due: 'in_14', lines: typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '430' }], cur).lines, send });
  await b.oneOff(ask('CAD', false));
  assert.equal(db.tables.client_profiles[0].currency, null, 'a draft saves nothing');
  await b.oneOff(ask('CAD'));
  assert.equal(db.tables.client_profiles[0].currency, 'CAD', 'the first send saves it');
  await b.oneOff(ask('USD'));
  assert.equal(db.tables.client_profiles[0].currency, 'CAD', 'a later invoice in another currency (picked by hand) leaves it');
});

// SP-17 (STRIPE-PARITY.md; NEXT.md 8 Dec 14:22 §7): an organisation's bank transfer details in the invoice's own
// currency, read from Stripe's funding_instructions answer in the shape its OpenAPI spec gives (financial_addresses of
// type sort_code, aba and swift, iban). No real Stripe call: the real adapter is given a stand-in fetch. Invented
// figures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bankDetailsFrom, bankFor, withBank, FUNDING_TRANSFER, stripeApi, stripeStandIn } from '../../src/lib/billing/stripe.js';
import { invoicePdf, hasPaymentDetails } from '../../src/lib/pdf/docs/invoice.js';

const US_ANSWER = { object: 'funding_instructions', currency: 'usd', funding_type: 'bank_transfer', livemode: false, bank_transfer: { country: 'US', type: 'us_bank_transfer', financial_addresses: [
  { type: 'aba', supported_networks: ['ach', 'domestic_wire_us'], aba: { account_number: '900123456789', bank_name: 'Test Bank', routing_number: '110000000' } },
  { type: 'swift', supported_networks: ['swift'], swift: { account_number: '900123456789', bank_name: 'Test Bank', swift_code: 'TSTEUS33' } },
] } };
const EU_ANSWER = { currency: 'eur', funding_type: 'bank_transfer', bank_transfer: { country: 'IE', type: 'eu_bank_transfer', financial_addresses: [
  { type: 'iban', supported_networks: ['sepa'], iban: { account_holder_name: 'The Clarity Project LTD', bic: 'TESTIE2D', country: 'IE', iban: 'IE29AIBK93115212345678' } },
] } };
const GB_ANSWER = { currency: 'gbp', funding_type: 'bank_transfer', bank_transfer: { country: 'GB', type: 'gb_bank_transfer', financial_addresses: [
  { type: 'sort_code', supported_networks: ['bacs', 'fps'], sort_code: { account_holder_name: 'The Clarity Project LTD', account_number: '00012345', sort_code: '108800' } },
] } };

test('each currency asks Stripe for its own kind of bank transfer', () => {
  assert.deepEqual(FUNDING_TRANSFER.GBP, { type: 'gb_bank_transfer' });
  assert.deepEqual(FUNDING_TRANSFER.USD, { type: 'us_bank_transfer' });
  assert.deepEqual(FUNDING_TRANSFER.EUR, { type: 'eu_bank_transfer', eu_bank_transfer: { country: 'IE' } });
  assert.equal(FUNDING_TRANSFER.CAD, undefined);
});

test('Stripe’s answer in each currency becomes the details the PDF shows', () => {
  assert.deepEqual(bankDetailsFrom(US_ANSWER), { currency: 'USD', kind: 'aba', accountName: '', bankName: 'Test Bank', routingNumber: '110000000', accountNumber: '900123456789', swiftCode: 'TSTEUS33' });
  assert.deepEqual(bankDetailsFrom(EU_ANSWER), { currency: 'EUR', kind: 'iban', accountName: 'The Clarity Project LTD', iban: 'IE29AIBK93115212345678', bic: 'TESTIE2D' });
  assert.equal(bankDetailsFrom(GB_ANSWER).sortCode, '108800');
  assert.equal(bankDetailsFrom({ bank_transfer: { financial_addresses: [] } }), null);
});

test('the real adapter sends the right request for US dollars (a stand-in fetch, never Stripe)', async () => {
  const asked = [];
  const fetcher = async (url, o) => { asked.push({ url, body: o.body }); return { ok: true, json: async () => US_ANSWER }; };
  const api = stripeApi('sk_test_standin00000000', fetcher);
  const got = await api.fundingInstructions('cus_Harbour1', 'USD');
  assert.match(asked[0].url, /\/v1\/customers\/cus_Harbour1\/funding_instructions$/);
  const body = new URLSearchParams(asked[0].body);
  assert.equal(body.get('currency'), 'usd');
  assert.equal(body.get('bank_transfer[type]'), 'us_bank_transfer');
  assert.equal(got.routingNumber, '110000000');
  const eu = stripeApi('sk_test_standin00000000', async (url, o) => { asked.push({ url, body: o.body }); return { ok: true, json: async () => EU_ANSWER }; });
  await eu.fundingInstructions('cus_Harbour1', 'EUR');
  assert.equal(new URLSearchParams(asked[1].body).get('bank_transfer[eu_bank_transfer][country]'), 'IE');
  assert.equal(await api.fundingInstructions('cus_Harbour1', 'CAD'), null);
});

test('kept per currency: pounds at the top as before, the rest beside them', () => {
  const gbp = bankDetailsFrom(GB_ANSWER);
  const usd = bankDetailsFrom(US_ANSWER);
  const both = withBank(gbp, 'USD', usd);
  assert.equal(bankFor(both, 'GBP').sortCode, '108800');
  assert.equal(bankFor(both, 'USD').routingNumber, '110000000');
  assert.equal(bankFor(both, 'EUR'), null);
  // An older profile's pounds details still read as pounds, and never as dollars.
  assert.equal(bankFor({ accountName: 'X', sortCode: '10-88-00', accountNumber: '1' }, 'GBP').accountNumber, '1');
  assert.equal(bankFor({ accountName: 'X', sortCode: '10-88-00', accountNumber: '1' }, 'USD'), null);
  assert.equal(bankFor(withBank(both, 'GBP', gbp), 'USD').routingNumber, '110000000');
});

test('the stand-in answers each currency in Stripe’s shape', async () => {
  const s = stripeStandIn();
  const cu = await s.customer({ name: 'Harbour Rowing Ltd' });
  assert.equal((await s.fundingInstructions(cu.id, 'USD')).kind, 'aba');
  assert.equal((await s.fundingInstructions(cu.id, 'EUR')).kind, 'iban');
  assert.equal((await s.fundingInstructions(cu.id)).sortCode, '10-88-00');
});

test('a US dollar organisation invoice shows US bank details; a euro one its IBAN', () => {
  const usd = JSON.stringify(invoicePdf({ number: 'CLARITY-0300', issuedOn: '2026-12-09', dueOn: '2027-01-08', orgName: 'Dubuque Fighting Saints', currency: 'USD',
    lines: [{ description: 'Coaching, December', amount: 420000 }], bank: bankDetailsFrom(US_ANSWER) }));
  assert.match(usd, /Routing number/);
  assert.match(usd, /110000000/);
  assert.match(usd, /SWIFT/);
  assert.doesNotMatch(usd, /Sort code/);
  const eur = JSON.stringify(invoicePdf({ number: 'CLARITY-0301', issuedOn: '2026-12-09', dueOn: '2027-01-08', orgName: 'Calder Wolfe Racing', currency: 'EUR',
    lines: [{ description: 'Coaching, December', amount: 300000 }], bank: bankDetailsFrom(EU_ANSWER) }));
  assert.match(eur, /IBAN/);
  assert.match(eur, /IE29AIBK93115212345678/);
  assert.doesNotMatch(eur, /Sort code/);
  assert.equal(hasPaymentDetails(bankDetailsFrom(EU_ANSWER), null), true);
});

// B176 (sweep slice 3): the organisation page shows its agreements in one card and never loses a fact it has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingFrom, billingOffer, cityOf, zoneFromCity } from '../../src/lib/coach/orgFacts.js';
import { loadPlaces, searchPlaces } from '../../src/lib/time/placeSearch.js';

const org = { id: 'o1', name: 'Harbour Rowing', billing_contact: null, billing_email: null, city: 'London', time_zone: null };
const contacts = [
  { id: 'c1', organisation_id: 'o1', name: 'Mia Hart', roles: ['sponsor'] },
  { id: 'c2', organisation_id: 'o1', name: 'Owen Pryce', email: 'Owen@Example.invalid', roles: ['buyer'] },
];

test('Who’s who’s Buyer is offered as the billing contact, an Invoices contact first, never once one is added', () => {
  assert.equal(billingOffer(org, contacts).name, 'Owen Pryce');
  assert.equal(billingOffer(org, [...contacts, { id: 'c3', organisation_id: 'o1', name: 'Ana Ruiz', roles: ['invoices'] }]).name, 'Ana Ruiz');
  assert.equal(billingOffer({ ...org, billing_contact: 'Owen Pryce' }, contacts), null);
  assert.deepEqual(billingFrom(org, contacts[1]), { billing_contact: 'Owen Pryce', billing_email: 'owen@example.invalid' });
  assert.deepEqual(billingFrom({ ...org, billing_email: 'ap@example.invalid' }, contacts[1]), { billing_contact: 'Owen Pryce' });
});

test('the city is its own, else the place its zone was picked from', () => {
  assert.equal(cityOf(org), 'London');
  assert.equal(cityOf({ time_zone_place: 'Dubuque, Iowa, US' }), 'Dubuque');
  assert.equal(cityOf({}), '');
});

test('the zone comes from the city', async () => {
  await loadPlaces();
  assert.equal(zoneFromCity(searchPlaces('London')).zone, 'Europe/London');
  assert.equal(zoneFromCity(searchPlaces('Dubuque')).zone, 'America/Chicago');
  assert.equal(zoneFromCity([]), null);
});

test('the page has one agreements card and City among the details', () => {
  const src = readFileSync(new URL('../../src/pages/coach/OrganisationPage.jsx', import.meta.url), 'utf8');
  assert.equal((src.match(/<Card label="Agreements/g) || []).length, 1);
  assert.doesNotMatch(src, /label="City"\s+value=/);
  assert.match(src, /<PersonRow name="City"/);
});

// Cycle 25 (NEXT.md 9 Dec 08:22 item 6): standing alone on its row, the offer says what the name is for.
test('the billing offer reads "Make Owen Pryce the billing contact"', async () => {
  const { buyerOfferWords } = await import('../../src/lib/coach/orgFacts.js');
  assert.equal(buyerOfferWords('Owen Pryce'), 'Make Owen Pryce the billing contact');
  assert.equal(buyerOfferWords('  Ngaire Tatham '), 'Make Ngaire Tatham the billing contact');
});

// B336 (cycle 29): the offer's words were named like a hook (useBuyerWords) and called inside a condition, which the
// rules of hooks fail. Nothing orgFacts exports is a hook, so nothing it exports is named use….
test('B336: orgFacts exports no name that reads as a hook', async () => {
  const all = await import('../../src/lib/coach/orgFacts.js');
  assert.deepEqual(Object.keys(all).filter((k) => /^use[A-Z]/.test(k)), []);
});

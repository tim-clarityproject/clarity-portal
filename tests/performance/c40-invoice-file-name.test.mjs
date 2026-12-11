// Cycle 40: an invoice PDF's name never ends its number at a bare "CLARITY-".
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileName } from '../../src/lib/agreements/orgInvoice.js';

test('a Stripe number is used as given', () => {
  assert.equal(fileName({ number: 'CLARITY-0153', orgName: 'Cymru Active', day: '2026-11-25' }), 'Invoice CLARITY-0153, Cymru Active, 25 Nov 2026.pdf');
});
test('an older portal number keeps its CLARITY- form', () => {
  assert.equal(fileName({ number: 1251, orgName: 'Cymru Active', day: '2026-11-25' }), 'Invoice CLARITY-1251, Cymru Active, 25 Nov 2026.pdf');
});
test('no number yet names no number', () => {
  for (const number of ['', '  ', null, undefined]) {
    const name = fileName({ number, orgName: 'Wexcombe Family Trust', day: '2026-12-09' });
    assert.equal(name, 'Invoice, Wexcombe Family Trust, 9 Dec 2026.pdf');
    assert.doesNotMatch(name, /CLARITY-,/);
  }
});

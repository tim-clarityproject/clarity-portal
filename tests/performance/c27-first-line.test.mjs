// C26-L2 (cycle 27): New invoice's first line left empty reads what the invoice is for, however many lines follow, so
// "What is it for?" is never asked twice (Stripe Invoicing has no second ask). Every other line still needs its words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanEditLines, cleanLines } from '../../src/lib/billing/invoiceLines.js';
import { typedInvoiceLines } from '../../src/lib/coach/financeData.js';

test('the server: an empty first line takes what it is for, with a second line after it', () => {
  const out = cleanLines([{ description: '', quantity: 1, unitMinor: 80000 }, { description: 'Travel', quantity: 1, unitMinor: 20000 }], 'A team workshop');
  assert.equal(out.length, 2);
  assert.equal(out[0].description, 'A team workshop');
  assert.equal(out[0].what_for, 'A team workshop');
  assert.equal(out[1].description, 'Travel');
});

test('the server: a later line with no words is still refused', () => {
  assert.equal(cleanLines([{ description: 'Workshop', quantity: 1, unitMinor: 80000 }, { description: '', quantity: 1, unitMinor: 20000 }], 'A team workshop'), null);
});

test('the server: a lone line still reads what it is for, and typed words still win', () => {
  assert.equal(cleanLines([{ description: '', quantity: 1, unitMinor: 50000 }], 'Keynote')[0].description, 'Keynote');
  assert.equal(cleanLines([{ description: 'Day one', quantity: 1, unitMinor: 50000 }, { description: 'Day two', quantity: 1, unitMinor: 50000 }], 'Workshop')[0].description, 'Day one');
});

test('an edit: a new empty first line takes what it is for; an empty later one is refused', () => {
  const out = cleanEditLines([{ description: '', quantity: 1, unitMinor: 1000 }, { description: 'Travel', quantity: 1, unitMinor: 500 }], 'Coaching');
  assert.equal(out[0].description, 'Coaching');
  assert.equal(cleanEditLines([{ description: 'Coaching', quantity: 1, unitMinor: 1000 }, { description: '', quantity: 1, unitMinor: 500 }], 'Coaching'), null);
});

test('the page: an empty first line among several says nothing; an empty second line asks for its words', () => {
  const ok = typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '800' }, { key: 'l2', description: 'Travel', quantity: '1', price: '200' }], 'GBP');
  assert.equal(ok.problem, null);
  assert.equal(ok.lines.length, 2);
  const missing = typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '800' }, { key: 'l2', description: '', quantity: '1', price: '200' }], 'GBP');
  assert.deepEqual(missing.problem, { at: 'l2:description', words: 'Type what this line is for to carry on.' });
});

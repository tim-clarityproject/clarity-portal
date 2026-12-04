// The plans are Basic, Pro and Executive (follow-up 7, part 6; Tim, 3 Dec, 15:01), and every price or rate reads
// "£19/month" (follow-up 7b; the money-rate rule of 19 Nov). The lasting check: no words people read (source strings,
// the legal text, the plan emails, Checkout's words, How it works) say "Individual plan", "Free plan", "On Individual",
// a plan called "Free" ("Free" only as Basic's price), or a rate in words ("£19 a month", "a year", "an hour",
// "per month", "/ month"). The pages are checked too, by tests/design/design-rules.mjs's `plan-words`.
// The database keeps 'free', 'individual' and 'executive' (and an agreement's 'Individual'); `planName` in
// src/lib/levels.js is the one place they become names. The tool called the Individual Performance Plan is a tool.
//   node --import ./tests/scores/register.mjs --test tests/performance/plan-names.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as lv from '../../src/lib/levels.js';
import { legalDocuments } from '../../src/content/legal.js';
import { HOW_IT_WORKS_PLANS } from '../../src/content/howItWorks.js';
import { checkoutText, planConfirmationEmail } from '../../src/lib/legal/planCancellation.js';
import { planCardEmail, planEndingEmail, planRefundedEmail, planStartedEmail } from '../../src/lib/email/planEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { KEEPS } from '../../src/lib/coach/day.js';
import { LEVELS as BUILDER_LEVELS } from '../../src/lib/coach/agreementBuilder.js';

const OLD = [
  [/\bIndividual plan\b/i, 'Individual plan'],
  [/\bFree plan\b/i, 'Free plan'],
  [/\bOn Individual\b/i, 'On Individual'],
  [/\b(?:on|to) Free\b/, 'a plan called Free'],
  [/£\s?\d[\d,.]*(?: a month| a year| an hour| per month| \/ month)/, 'a rate in words'],
];
const problemsIn = (text) => OLD.filter(([re]) => re.test(text)).map(([, what]) => what);

// Words in the source, comments left out (line comments, block comments and JSX comments).
const uncommented = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');
function filesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(jsx?|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

test('no source file says an old plan name or a rate in words, outside its comments', () => {
  const found = [];
  for (const file of [...filesUnder('src'), ...filesUnder('api')]) {
    if (file.startsWith(join('src', 'pages', 'designReference'))) continue; // the design gallery's frozen examples
    const text = uncommented(readFileSync(file, 'utf8'));
    for (const what of problemsIn(text)) found.push(`${file}: ${what}`);
  }
  assert.deepEqual(found, []);
});

test('the names come from one place: Basic, Pro and Executive, the stored values kept', () => {
  assert.deepEqual(lv.PLANS.map((p) => [p.level, p.name]), [['free', 'Basic'], ['individual', 'Pro'], ['executive', 'Executive']]);
  assert.deepEqual(lv.LEVELS, ['free', 'individual', 'executive']);
  for (const [stored, name] of [['free', 'Basic'], ['individual', 'Pro'], ['Individual', 'Pro'], ['executive', 'Executive'], ['Executive', 'Executive'], ['', 'Basic'], [null, 'Basic']]) {
    assert.equal(lv.planName(stored), name, String(stored));
  }
  // "Free" is only Basic's price.
  assert.ok(!lv.PLANS.some((p) => p.name === 'Free'));
  assert.equal(lv.priceWords('free', 'month'), 'Free');
  assert.deepEqual(KEEPS.map((k) => k.label), ['Pro', 'Basic'], 'the coach\'s close: which level the client keeps');
  assert.deepEqual(BUILDER_LEVELS.map((k) => k.label), ['Executive, for the length of the agreement', 'Pro, for the length of the agreement']);
  assert.equal(lv.planLine('individual'), 'Pro');
  assert.equal(lv.chosenLine('free'), 'You’re on Basic.');
});

test('prices read £19/month and £190/year, never in words', () => {
  assert.deepEqual(lv.PLANS.filter((p) => p.month).map((p) => [p.price, p.yearly]), [['£19/month', '£190/year'], ['£49/month', '£490/year']]);
  for (const level of ['individual', 'executive']) for (const every of ['month', 'year']) assert.deepEqual(problemsIn(checkoutText(level, every)), [], `${level} ${every}`);
});

test('the Terms, the Privacy Policy, the Data Storage Notice and How it works use the new names and rates', () => {
  const words = (doc) => JSON.stringify(doc);
  for (const [key, doc] of Object.entries(legalDocuments)) assert.deepEqual(problemsIn(words(doc)), [], key);
  const terms = words(legalDocuments.terms);
  assert.ok(terms.includes('Basic, which is free; Pro, £19/month or £190/year; and Executive, £49/month or £490/year'));
  assert.ok(terms.includes('If you move to a lower plan, tools outside it lock, but you can still download anything you saved with them.'));
  assert.deepEqual(problemsIn(HOW_IT_WORKS_PLANS.text), []);
  assert.ok(HOW_IT_WORKS_PLANS.text.startsWith('Basic is free.'));
});

test('the plan emails name Basic, Pro and Executive, and their prices as rates', () => {
  const link = 'https://portal.example.invalid/my-account/plan';
  const docs = [
    planStartedEmail({ firstName: 'Sam', level: 'individual', interval: 'month', portalLink: link }),
    planStartedEmail({ firstName: 'Sam', level: 'executive', interval: 'year', portalLink: link, manageLink: link, termsLink: link, paidDayWords: 'Thu 3 Dec', lastDayWords: 'Thu 17 Dec' }),
    planEndingEmail({ firstName: 'Sam', level: 'individual', endDayWords: 'Fri 18 Dec', portalLink: link }),
    planRefundedEmail({ firstName: 'Sam', level: 'executive', refundedMinor: 4900, portalLink: link }),
    planCardEmail({ firstName: 'Sam', level: 'individual', graceDayWords: 'Thu 10 Dec', planLink: link }),
    planConfirmationEmail({ firstName: 'Sam', level: 'individual', interval: 'year', paidDayWords: 'Thu 3 Dec', lastDayWords: 'Thu 17 Dec', manageLink: link, termsLink: link }),
  ];
  for (const d of docs) {
    const r = renderEmail(d);
    assert.deepEqual(problemsIn(`${r.subject} ${r.text}`), [], r.subject);
  }
  assert.equal(renderEmail(docs[0]).subject, 'Your Pro plan has started');
  assert.match(renderEmail(docs[4]).text, /you move to Basic and keep everything/);
});

test('an invoice line from Stripe names the plan as Pro and its rate as £19.00/month (display only)', async () => {
  const { shownInvoiceLine } = await import('../../src/lib/billing/invoiceLine.js');
  assert.equal(shownInvoiceLine('1 × The Clarity Portal, Individual (at £19.00 / month)'), '1 × The Clarity Portal, Pro (at £19.00/month)');
  assert.equal(shownInvoiceLine('The Clarity Portal, Executive (at £490.00 / year)'), 'The Clarity Portal, Executive (at £490.00/year)');
  assert.equal(shownInvoiceLine('Coaching, payment 2 of 3'), 'Coaching, instalment 2 of 3');
});

// The plan we put forward (follow-up 11c, part 2; Tim, 4 Dec): Executive for senior leaders, Pro for everyone else.
//   node --import ./tests/scores/register.mjs --test tests/performance/recommend-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSeniorTitle, recommendedPlan } from '../../src/lib/plans/recommend.js';

test('the profile’s role: CEO or executive and Head coach put Executive forward; Leader, Other and empty put Pro', () => {
  assert.equal(recommendedPlan({ role: 'ceo_executive' }), 'executive');
  assert.equal(recommendedPlan({ role: 'head_coach' }), 'executive');
  for (const role of ['leader', 'other', '', null, undefined, 'something new']) assert.equal(recommendedPlan({ role }), 'individual', String(role));
  assert.equal(recommendedPlan(), 'individual');
});

test('senior job titles put Executive forward, whatever their case and punctuation', () => {
  for (const t of ['CEO', 'Chief Executive', 'Founder', 'Co-founder & CEO', 'cofounder', 'Owner', 'Managing Director', 'M.D.', 'MD',
    'President', 'Chair', 'Chief People Officer', 'Chief Operating Officer', 'CFO', 'COO', 'CTO', 'CMO', 'CPO', 'CHRO', 'Partner',
    'Principal', 'Director', 'Executive Director', 'Vice President, Sales', 'VP Engineering', 'General Manager', 'Head of Marketing',
    'Head Coach', 'Director of Rugby', 'Director of Football', 'Performance Director']) {
    assert.equal(isSeniorTitle(t), true, t);
    assert.equal(recommendedPlan({ title: t }), 'executive', t);
  }
});

test('other titles, and senior words that aren’t a senior leader’s, put Pro forward', () => {
  for (const t of ['Portfolio manager', 'Account executive', 'Product owner', 'Executive assistant', 'Assistant to the Managing Director',
    'Software engineer', 'Team leader', 'Coach', 'Analyst', 'Headteacher assistant', '', null]) {
    assert.equal(isSeniorTitle(t), false, String(t));
    assert.equal(recommendedPlan({ role: 'other', title: t }), 'individual', String(t));
  }
});

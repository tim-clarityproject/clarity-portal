// Switching sides (follow-up 14, item 3; Tim, 7 Dec 2026): the coach menu's "My own portal" above Settings, opening
// /welcome; the client menu's "Coach portal" above My Account, opening /coach, only for someone with a coach row.
// The browser walk, with the sign-in's code carried over (aal2), is tests/signin/coach-auth-flows.mjs PARTS=switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coachFrameMenu, OWN_PORTAL_ITEM } from '../../src/lib/coach/navigation.js';
import { COACH_PORTAL_ITEM, FRAME_MENU, PREPARING_MENU, withCoachPortal } from '../../src/lib/navigation.js';

const names = (items) => items.map((i) => i.name);

test('the coach menu: My own portal at the foot, just above Settings, opening Home, for the owner and an associate', () => {
  for (const isOwner of [true, false]) {
    const menu = coachFrameMenu({ isOwner, pathname: '/coach' });
    assert.deepEqual(names(menu.foot), ['My own portal', 'Settings']);
    assert.equal(menu.foot[0].to, '/welcome');
    assert.ok(!menu.groups.flat().some((i) => i.key === OWN_PORTAL_ITEM.key), 'only at the foot');
  }
});

test('the client menu: Coach portal just above My Account, opening /coach, only for a coach', () => {
  assert.deepEqual(names(withCoachPortal(FRAME_MENU.foot, true)), ['Breathe', 'Coach portal', 'My Account']);
  assert.equal(withCoachPortal(FRAME_MENU.foot, true)[1].to, '/coach');
  assert.deepEqual(names(withCoachPortal(FRAME_MENU.foot, false)), ['Breathe', 'My Account']);
  assert.deepEqual(names(withCoachPortal(PREPARING_MENU.foot, true)), ['Coach portal', 'My Account']);
  assert.equal(withCoachPortal(FRAME_MENU.foot, false), FRAME_MENU.foot, 'unchanged for everyone else');
  assert.equal(COACH_PORTAL_ITEM.name, 'Coach portal', 'sentence case (CLAUDE.md, Capitals)');
  assert.equal(OWN_PORTAL_ITEM.name, 'My own portal');
});

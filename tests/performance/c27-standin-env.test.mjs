// NEXT.md 9 Dec 16:22 item 11 (cycle 27): the stand-in's notices run has a from address, as the live site always does,
// so a workshop's .ics is made for a coach with no "Email clients see" (B146) and suites can read it back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { standInEnv } from '../coach/notices-standin.mjs';
import { noReplyAddress } from '../../api/_inviteNotices.js';

test('the stand-in gives the server a no-reply address', () => {
  assert.equal(noReplyAddress(standInEnv()), 'no-reply@theclarityproject.co.uk');
  assert.equal(noReplyAddress(standInEnv({ google: true })), 'no-reply@theclarityproject.co.uk');
  assert.equal(standInEnv({ google: true }).GOOGLE_CALENDAR_CLIENT_ID, 'id');
  assert.equal(standInEnv().GOOGLE_CALENDAR_CLIENT_ID, undefined);
});

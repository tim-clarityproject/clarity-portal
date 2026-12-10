// Cycle 25, agree: the smaller items of NEXT.md 9 Dec 09:22 (B227 to B230, B232, B242, B243, B245, B247), each held here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOKING_LINES, bookingLines, leadTimeline, wonAgreementAction, wonPlan } from '../../src/lib/coach/crm.js';
import { discoveryTitle, linkOffersNothing, noOpenTimesLine } from '../../src/lib/coach/calendar.js';
import { leadOrganisationPatch } from '../../src/lib/coach/guestLinkWords.js';
import { coverFrom } from '../../src/lib/coach/model.js';
import { awayInsideLine, settingsSectionLine } from '../../src/content/pageLines/coach.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B230: the won toast makes no false claim, and offers "Make their agreement"', () => {
  const plan = wonPlan({ id: 'l1', coach_id: 'c1', name: 'Aoife Byrne', email: 'aoife@example.invalid' }, { stages: [{ id: 'w', is_won: true }], profileId: 'p1', eventId: 'e1', nowIso: '2026-12-09T10:00:00Z', todayKey: '2026-12-09' });
  assert.equal(plan.toast, 'Aoife is a client now.');
  assert.doesNotMatch(plan.toast, /agreement/);
  assert.equal(plan.clientId, 'p1');
  // They and them (Tim, 19 Nov): no record keeps pronouns, so never "her" or "his".
  assert.equal(wonAgreementAction({ name: 'Aoife Byrne' }), 'Make their agreement');
  assert.match(read('src/pages/coach/leadParts.jsx'), /action: quoteRecord \? null : \{ label: wonAgreementAction\(/);
});

test('B247: a single-use link booking is logged "From a booking link."', () => {
  assert.equal(BOOKING_LINES('Discovery call', { fromLink: true }).booked.detail, 'From a booking link.');
  assert.equal(BOOKING_LINES('Discovery call').booked.detail, 'From your Discovery call page.');
  const lead = { id: 'l1', coach_id: 'c1', booking_id: 'b1', created_at: '2026-12-09T10:00:00Z' };
  const shown = bookingLines(lead, { booking: { id: 'b1', source: 'link', created_at: '2026-12-09T10:00:00Z' }, callName: 'Discovery call' });
  assert.deepEqual(shown.map((e) => e.detail), ['From a booking link.', 'From a booking link.']);
  const rows = leadTimeline([{ id: 'e1', lead_id: 'l1', kind: 'booking', happened_at: '2026-12-09T10:00:00Z', happened_on: '2026-12-09', data: { booking_id: 'b1' } }],
    { lead, todayKey: '2026-12-09', bookings: [{ id: 'b1', source: 'link' }] });
  assert.deepEqual(rows[0].lines, ['From a booking link.']);
});

test('B245: a Discovery call reads "Discovery call: Søren" from its kind, old rows too', () => {
  assert.equal(discoveryTitle({ kind: 'chemistry', title: 'Søren' }), 'Discovery call: Søren');
  assert.equal(discoveryTitle({ kind: 'chemistry', title: 'Discovery call: Lucy Fairbairn' }), null);
  assert.equal(discoveryTitle({ kind: 'client_call', title: 'Grace Adeyemi' }), null);
});

test('B227: a lead’s Book a call starts with the lead invited and Discovery call chosen, and its link carries the email', () => {
  const page = read('src/pages/coach/LeadPage.jsx');
  assert.match(page, /state: \{ title: bookName, kind: 'chemistry', email: lead\.email \|\| ''(?:, leadId: lead\.id)? \}/); // B343 (cycle 30) adds the lead's id
  const book = read('src/pages/coach/BookCall.jsx');
  assert.match(book, /paste: !client && !group && start\?\.email \? String\(start\.email\)\.trim\(\) : ''/);
  assert.match(book, /forEmail: other \? start\?\.email \|\| '' : client\?\.email \|\| ''/);
});

test('B228: a single-use link with no Open for calls times says so', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  assert.equal(linkOffersNothing({ data: {}, settings: null, coachZone: 'Europe/London', now, minutes: 30, notice: 24, ahead: 4 }), true);
  const block = { id: 'o1', starts_at: '2026-12-15T10:00:00Z', ends_on: null, ends_at: '2026-12-15T12:00:00Z', call_type_id: null };
  assert.equal(linkOffersNothing({ data: { openBlocks: [block] }, settings: null, coachZone: 'Europe/London', now, minutes: 30, notice: 24, ahead: 4 }), false);
  assert.equal(noOpenTimesLine(4), 'You’ve no Open for calls times in the next 4 weeks.');
  assert.equal(noOpenTimesLine(1), 'You’ve no Open for calls times in the next week.');
  assert.match(read('src/pages/coach/BookCall.jsx'), /Set Open for calls<\/TextLink>/);
});

test('B229: a Health Check sent to someone new gives the lead its organisation', () => {
  assert.deepEqual(leadOrganisationPatch('Ridgeline Freight do Brasil', []), { organisation: 'Ridgeline Freight do Brasil', organisation_id: null });
  assert.deepEqual(leadOrganisationPatch('  harbour rowing ', [{ id: 'o1', name: 'Harbour Rowing' }]), { organisation: 'Harbour Rowing', organisation_id: 'o1' });
  assert.equal(leadOrganisationPatch('  ', []), null);
  assert.match(read('src/pages/coach/SendTool.jsx'), /if \(leadId\) await giveLeadOrganisation\(leadId, f\.label, organisations\);/);
});

test('B232, B242, B243: Away and cover', () => {
  assert.equal(awayInsideLine(3), '3 sessions are booked inside.');
  assert.equal(awayInsideLine(1), '1 session is booked inside.');
  const jan = { id: 'a1', starts_on: '2027-01-06', ends_on: '2027-01-17' };
  const feb = { id: 'a2', starts_on: '2027-02-15', ends_on: '2027-02-19' };
  assert.equal(coverFrom(feb, [jan, feb], []).id, 'a2');
  assert.equal(coverFrom(null, [jan, feb], [{ starts_on: '2027-01-06', ends_on: '2027-01-17' }]).id, 'a2');
  assert.equal(coverFrom(null, [], []), null);
  assert.equal(settingsSectionLine('Away and cover'), 'Plan time away, and who covers your clients while you’re gone.');
  const settings = read('src/pages/coach/Settings.jsx');
  assert.match(settings, /then tick when they’ve said yes\.`/);
  assert.match(settings, /Ask each client before cover starts\./);
  assert.doesNotMatch(settings, /Each client agrees first/);
  // B486 (cycle 36): every item with a person in it, sessions and calls (awayInside.js), replaced sessionsInPause here.
  assert.match(settings, /bookedInsideAway\(\{ items: calItems, sessions, invited: calGuests, clients, groups, bookings \}, \{ from: a\.starts_on, to: a\.ends_on/);
});

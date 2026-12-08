// CM (build list; NEXT.md 7 Dec 20:30 item 9 and 8 Dec 00:35 answer 7; migration 116): the coach menu by who people
// are, Guests and Network moved, Send a tool to a person picked, and "Email it" sent by the server. The browser proof
// is tests/coach/cm-send-tool.mjs; the database's is supabase/116_send_a_tool_to_people_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { coachFrameMenu, coachTitle, GUESTS_MOVED_TO, NETWORK_MOVED_TO } from '../../src/lib/coach/navigation.js';
import { EMPTY_LEAD_FILTERS, filterLeads, leadFilterCount, leadListFromView, sourceWords } from '../../src/lib/coach/crm.js';
import { networkPath } from '../../src/lib/coach/network.js';
import { peopleToPick, personFirst, PICK_MAX } from '../../src/lib/coach/sendToolPeople.js';
import { TOOL_EMAIL_WORDS, toolEmailWords } from '../../src/lib/coach/toolEmailWords.js';
import { GUEST_WORDS } from '../../src/lib/coach/guestLinkWords.js';
import { TOOLS } from '../../src/lib/navigation.js';
import { toolLinkEmail } from '../../src/lib/email/linkEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { askedFor, toolLinkSend } from '../../api/_routes/coach-send.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('the menu by who people are: Today, Calendar, To-dos, Needs you · Clients, Leads, Contacts · Finances', () => {
  const owner = coachFrameMenu({ isOwner: true, pathname: '/coach' });
  assert.deepEqual(owner.groups.map((g) => g.map((r) => r.name)), [['Today', 'Calendar', 'To-dos', 'Needs you'], ['Clients', 'Leads', 'Contacts'], ['Finances']]);
  assert.deepEqual(owner.foot.map((r) => r.name), ['My own portal', 'Settings']);
  const associate = coachFrameMenu({ isOwner: false, pathname: '/coach' });
  assert.deepEqual(associate.groups.map((g) => g.map((r) => r.name)), [['Today', 'Calendar', 'To-dos', 'Needs you'], ['Clients'], []]);
  assert.equal(coachTitle('/coach/contacts'), 'Contacts, Clarity Coach');
  assert.equal(coachFrameMenu({ isOwner: true, pathname: '/coach/contacts' }).groups[1].find((r) => r.key === 'contacts').current, true);
});

test('Guests and Network move: Leads narrowed to Sent a tool (an associate their Clients); Network is Contacts', () => {
  assert.deepEqual(GUESTS_MOVED_TO, { owner: '/coach/leads?sent=1', associate: '/coach/clients' });
  assert.equal(NETWORK_MOVED_TO, '/coach/contacts');
  assert.equal(networkPath({ tab: 'map' }), '/coach/contacts?tab=map');
  const app = src('src/pages/coach/CoachApp.jsx');
  assert.match(app, /<Route path="contacts" element=\{<OwnerOnly is=\{isOwner\} sure=\{roleSure\}/);
  assert.match(app, /<Route path="network\/\*" element=\{<NetworkMoved \/>\} \/>/);
  assert.match(app, /<Route path="guests\/\*"/);
  assert.ok(!existsSync(new URL('../../src/pages/coach/Guests.jsx', import.meta.url)), 'the Guests page is gone');
  assert.ok(!/['"]Guests['"]|['"]Network['"]/.test(src('src/lib/coach/navigation.js').replace(/\/\/.*$/gm, '')), 'no Guests or Network page name left in the map');
});

test('Leads’ Sent a tool: a lead with a link, or one made by sending one; counted as a filter and kept in a view', () => {
  const ctx = { todayKey: '2026-12-08', stages: [], sentLeadIds: new Set(['b']) };
  const leads = [{ id: 'a', name: 'Amy', source: 'manual' }, { id: 'b', name: 'Ben', source: 'referral' }, { id: 'c', name: 'Cat', source: 'tool' }];
  assert.deepEqual(filterLeads(leads, { ...EMPTY_LEAD_FILTERS, sent: ['tool'] }, ctx).map((l) => l.id), ['b', 'c']);
  assert.deepEqual(filterLeads(leads, EMPTY_LEAD_FILTERS, ctx).map((l) => l.id), ['a', 'b', 'c']);
  assert.equal(leadFilterCount({ ...EMPTY_LEAD_FILTERS, sent: ['tool'] }), 1);
  assert.deepEqual(leadListFromView({ filters: { sent: ['tool'] } }).filters.sent, ['tool']);
  assert.equal(sourceWords({ source: 'tool' }), 'Sent a tool');
  assert.equal(sourceWords({ source: 'network' }), 'Your contacts');
});

test('the people to pick: clients, open leads and contacts by name, organisation or email, the one picked kept first', () => {
  const clients = [{ id: 'c1', name: 'Sam Carter', email: 'Sam@Example.com' }, { id: 'c2', name: 'Old Client', status: 'past' }, { id: 'c3', name: 'Gone', merged_into: 'c1' }];
  const leads = [{ id: 'l1', name: 'Lee Ross', organisation: 'Kestrel' }, { id: 'l2', name: 'Won Lead', won_at: '2026-01-01' }, { id: 'l3', name: 'Cold Lead', cold_at: '2026-01-01' }];
  const contacts = [{ id: 'n1', name: 'Harriet Moss', email: 'h@example.com' }];
  const all = peopleToPick({ clients, leads, contacts });
  assert.deepEqual(all.list.map((p) => `${p.kindWord}:${p.name}`), ['Client:Sam Carter', 'Client:Old Client', 'Lead:Lee Ross', 'Contact:Harriet Moss']);
  assert.equal(all.byKey.get('client:c1').email, 'sam@example.com');
  assert.deepEqual(peopleToPick({ clients, leads, contacts, find: 'kestrel' }).list.map((p) => p.name), ['Lee Ross']);
  assert.deepEqual(peopleToPick({ clients, leads, contacts, find: 'h@exa' }).list.map((p) => p.name), ['Harriet Moss']);
  const kept = all.byKey.get('contact:n1');
  assert.deepEqual(peopleToPick({ clients, leads, contacts, find: 'sam', keep: kept }).list.map((p) => p.name), ['Harriet Moss', 'Sam Carter']);
  assert.deepEqual(peopleToPick({ clients, leads, contacts, keep: kept }).list.map((p) => p.name), ['Harriet Moss'], 'once picked, the list is just them');
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, name: `Person ${i}` }));
  assert.equal(peopleToPick({ clients: many }).list.length, PICK_MAX);
  assert.equal(personFirst('  Sam   Carter '), 'Sam');
});

test('no "guest" in the coach’s words, and the new lines', () => {
  for (const [k, v] of Object.entries(GUEST_WORDS)) assert.ok(!/guest/i.test(typeof v === 'function' ? v('Sam') : v), k);
  assert.equal(GUEST_WORDS.emailIt('Sam'), 'Email it to Sam');
  assert.equal(GUEST_WORDS.emailed('Sam'), 'Emailed to Sam.');
  assert.equal(GUEST_WORDS.madeLead('Gwen'), 'Gwen joined your leads.');
  const coachSrc = ['src/pages/coach/SendTool.jsx', 'src/pages/coach/Leads.jsx', 'src/pages/coach/NetworkPanels.jsx', 'src/pages/coach/Settings.jsx'].map(src).join('\n');
  assert.ok(!/['"`>][^'"`<]*\bguests?\b[^'"`<]*['"`<]/i.test(coachSrc.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/guestLink|guest_link|GUEST_WORDS|useGuestLink|loadGuestLinks|sendGuestLink|emailGuestLink/g, '')), 'no guest words on these pages');
});

test('the Email it email: the tool, the coach’s name, the link and the code, through the one template', () => {
  const doc = toolLinkEmail({ firstName: 'Sam Carter', coachName: 'Dr Tim Dutton', coachFirst: 'Tim', toolLabel: 'Get unstuck', inSentence: 'get unstuck', time: '~15 minutes',
    link: 'https://portal.theclarityproject.co.uk/guest/abc', code: 'TGW7W4', email: 'sam@example.com' });
  assert.equal(doc.subject, 'Get unstuck, from Dr Tim Dutton');
  const { text, html } = renderEmail(doc);
  for (const w of ['Hi Sam,', 'Dr Tim Dutton has sent you a link to get unstuck.', 'It takes ~15 minutes, and your answers are kept as you go.', 'https://portal.theclarityproject.co.uk/guest/abc', 'TGW7W4', 'sam@example.com', 'The link works for 90 days.', 'You get this because Dr Tim Dutton sent you a tool.']) assert.ok(text.includes(w), w);
  assert.ok(html.includes('Open Get unstuck'));
  assert.throws(() => toolLinkEmail({ coachName: 'Tim', toolLabel: 'Get unstuck', link: 'http://evil.example/x', code: 'TGW7W4', email: 'a@b.co' }));
  assert.throws(() => toolLinkEmail({ coachName: 'Tim', toolLabel: 'Get unstuck', link: 'https://x.example/x', code: '', email: 'a@b.co' }));
});

test('the email’s tool words agree with TOOLS', () => {
  const keys = { grow: 'grow', 'give-feedback': 'fb', 'prepare-conversation': 'prep', 'performance-plan': 'ipp' };
  for (const [tool, k] of Object.entries(keys)) {
    assert.equal(TOOL_EMAIL_WORDS[tool].label, TOOLS[k].name, tool);
    assert.ok(TOOLS[k].time.endsWith(TOOL_EMAIL_WORDS[tool].time), `${tool}: ${TOOLS[k].time}`);
  }
  assert.equal(toolEmailWords('nothing'), null);
});

// A stand-in for the database as the coach (the server reads everything as the caller).
function fakeCaller({ copy = { ok: true, link_path: '/guest/abc', code: 'TGW7W4', for_email: 'Sam@Example.com', for_name: 'Sam', tool: 'grow', tool_label: 'Get unstuck' }, copyError = null } = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (fn, args) => { calls.push([fn, args]); if (fn === 'guest_link_copy') return { data: copyError ? null : copy, error: copyError }; return { data: true, error: null }; },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Alex Morgan', display_first_name: 'Alex', email: 'alex@example.com' } }) }) }) }),
  };
}
const LINK = '5eed0600-0002-4000-8000-000000000001';

test('Email it on the server: to the link’s own email, from the coach’s full name, replying to the coach, then recorded', async () => {
  assert.deepEqual(askedFor({ kind: 'tool_link', linkId: LINK }), { kind: 'tool_link', id: LINK });
  assert.equal(askedFor({ kind: 'tool_link', linkId: 'nope' }), null);
  const asCaller = fakeCaller();
  const sent = [];
  const out = await toolLinkSend({ asCaller, userId: 'u1', linkId: LINK, origin: 'https://portal.theclarityproject.co.uk', send: async (_env, m) => { sent.push(m); return 'sent'; } });
  assert.deepEqual(out, { status: 200, body: { sent: true, people: 1 } });
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].to, sent[0].fromName, sent[0].replyTo, sent[0].doc.subject], ['sam@example.com', 'Alex Morgan', 'alex@example.com', 'Get unstuck, from Alex Morgan']);
  assert.ok(renderEmail(sent[0].doc).text.includes('https://portal.theclarityproject.co.uk/guest/abc'));
  assert.deepEqual(asCaller.calls.map(([fn]) => fn), ['guest_link_copy', 'guest_link_emailed']);
});

test('Email it on the server: refusals', async () => {
  const notMine = await toolLinkSend({ asCaller: fakeCaller({ copyError: { code: '42501' } }), userId: 'u1', linkId: LINK, origin: 'https://x.example', send: async () => 'sent' });
  assert.equal(notMine.status, 404);
  const closed = await toolLinkSend({ asCaller: fakeCaller({ copy: { ok: false } }), userId: 'u1', linkId: LINK, origin: 'https://x.example', send: async () => 'sent' });
  assert.equal(closed.body.reason, 'closed');
  const noEmail = await toolLinkSend({ asCaller: fakeCaller({ copy: { ok: true, link_path: '/guest/a', code: 'TGW7W4', for_email: null, tool: 'grow' } }), userId: 'u1', linkId: LINK, origin: 'https://x.example', send: async () => 'sent' });
  assert.equal(noEmail.body.reason, 'nobody');
  const failed = fakeCaller();
  const out = await toolLinkSend({ asCaller: failed, userId: 'u1', linkId: LINK, origin: 'https://x.example', send: async () => 'unsure' });
  assert.equal(out.status, 502);
  assert.ok(!failed.calls.some(([fn]) => fn === 'guest_link_emailed'), 'an email that may not have gone is never recorded as sent');
  const preview = await toolLinkSend({ asCaller: fakeCaller(), userId: 'u1', linkId: LINK, origin: 'https://x.example', send: async () => 'skipped' });
  assert.equal(preview.body.reason, 'setup');
});

test('Email it reaches the server through the coach router, never a new function file; the stand-in writes it to a file', () => {
  assert.match(src('api/coach.js'), /'coach-send': coachSend/);
  assert.match(src('src/lib/coach/guestLinks.js'), /apiFetch\('\/api\/coach-send'/);
  assert.match(src('tests/scale/stack.mjs'), /path === '\/tool-email'/);
  assert.ok(!/mailto:/.test(src('src/pages/coach/SendTool.jsx')), 'no mailto any more');
});

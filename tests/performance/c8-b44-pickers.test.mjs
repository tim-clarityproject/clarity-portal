// Cycle 8, B44's hidden quote record in pickers (NEXT.md 8 Dec 14:22 §2, h9's calls: "bug, hide it"). A client record
// made only to carry an open lead's quote (136's coach_leads.quote_profile_id) isn't a client yet: the Clients list
// already left it out (clientData.js); now no picker offers it either. The portal's own `clients` keeps it, since the
// lead's page, the agreement builder and Mark as won find it by id (AgreementStart's LeadQuote, leadParts' won).
//
//   node --import ./tests/scores/register.mjs --test tests/performance/c8-b44-pickers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickableClients } from '../../src/lib/coach/pickableClients.js';
import { peopleToPick } from '../../src/lib/coach/sendToolPeople.js';
import { pickPeople } from '../../src/lib/coach/calendar.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const sam = { id: 'P1', name: 'Sam Carter', email: 'sam@example.invalid', status: 'active' };
const quoteRecord = { id: 'P2', name: 'Amelia Thornbury', email: 'amelia@example.invalid', status: 'active' };
const lead = { id: 'L1', name: 'Amelia Thornbury', email: 'amelia@example.invalid', quote_profile_id: 'P2', won_at: null, won_profile_id: null, merged_into: null };
const clients = [sam, quoteRecord];

test('an open lead’s quote record is left out of what pickers offer', () => {
  assert.deepEqual(pickableClients(clients, [lead]).map((c) => c.id), ['P1']);
});

test('once the lead is won (or merged away) the record is a client and is offered', () => {
  assert.deepEqual(pickableClients(clients, [{ ...lead, won_at: '2026-12-08T10:00:00Z', won_profile_id: 'P2' }]).map((c) => c.id), ['P1', 'P2']);
  assert.deepEqual(pickableClients(clients, [{ ...lead, merged_into: 'L9' }]).map((c) => c.id), ['P1', 'P2']);
});

test('with no quote record the very same array comes back, and the same answer while nothing changes (memos hold)', () => {
  const leads = [{ ...lead, quote_profile_id: null }];
  assert.equal(pickableClients(clients, leads), clients);
  const leads2 = [lead];
  const a = pickableClients(clients, leads2);
  assert.equal(pickableClients(clients, leads2), a);
  assert.deepEqual(pickableClients(null, leads2), []);
});

test('Send a tool offers Amelia once, as the lead, never as a client', () => {
  const { list } = peopleToPick({ clients: pickableClients(clients, [lead]), leads: [lead], find: 'amelia' });
  assert.equal(list.length, 1);
  assert.equal(list[0].kind || list[0].key.split(':')[0], 'lead');
});

test('Book a call’s guests never find the quote record', () => {
  assert.equal(pickPeople('amel', { clients: pickableClients(clients, [lead]) }).length, 0);
  assert.equal(pickPeople('sam', { clients: pickableClients(clients, [lead]) }).length, 1);
});

test('the portal hands pickers pickClients, and keeps clients whole for finding a record by id', () => {
  const app = read('src/pages/coach/CoachApp.jsx');
  assert.match(app, /pickClients: pickableClients\(own\('client_profiles'/);
  assert.match(app, /clients: own\('client_profiles', \(rows\) => rows\.filter\(\(p\) => !p\.merged_into\), ':current'\),/);
  // Every picker reads pickClients.
  const pickers = {
    'src/pages/coach/calendarPick.jsx': /pickPeople\(q, \{ clients: cal\.pickClients \|\| cal\.clients/,
    'src/pages/coach/calendarPanels.jsx': /pickPeople\(q, \{ clients: cal\.pickClients \|\| cal\.clients/,
    'src/pages/coach/BookCall.jsx': /bookWhoChoices\(\{ clients: portal\?\.pickClients \|\| data\.clients/,
    'src/pages/coach/SendTool.jsx': /pickClients: clients = \[\], leads = \[\], isOwner, todayKey/,
    'src/pages/coach/todoParts.jsx': /pickClients: clients = \[\], leads = \[\], todayKey \} = useCoachPortal/,
    'src/pages/coach/frameParts.jsx': /\.\.\.\(pickClients \|\| clients\)\.map\(\(p\) => \(\{ key: `c:/,
    'src/pages/coach/financeParts.jsx': /pickClients: clients, organisations \} = useCoachPortal/,
    'src/pages/coach/TodoListPage.jsx': /\[\.\.\.\(pickClients \|\| clients\)\]\.filter/,
    'src/pages/coach/Todos.jsx': /\[\.\.\.\(pickClients \|\| clients\)\]\.filter/,
    'src/pages/coach/GroupPage.jsx': /const free = \(pickClients \|\| clients\)\.filter/,
    'src/pages/coach/Settings.jsx': /options=\{\(pickClients \|\| clients\)\.filter/,
  };
  for (const [file, re] of Object.entries(pickers)) assert.match(read(file), re, file);
  // The to-do's own Client chip too.
  assert.match(read('src/pages/coach/todoParts.jsx'), /\.\.\.\[\.\.\.\(pickClients \|\| clients\)\]\.sort/);
});

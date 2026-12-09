// The clients a coach picks from (cycle 8, B44's hidden quote record; NEXT.md 8 Dec 14:22 §2, h9's calls): a client
// record made only to carry an open lead's quote (136's coach_leads.quote_profile_id) isn't a client yet, so no picker
// offers it (Add a session, Book a call's guests, Send a tool, a to-do's client, a list's client, New invoice's search,
// Search, a group's members, Settings' client rows). The portal's own `clients` keeps it, since the lead's page, the
// agreement builder and Mark as won find it by its id; only what is offered to pick from leaves it out, as HubSpot
// offers contacts, never a deal's working record.

import { quoteOnlyProfiles } from './leadQuote.js';

let last = { clients: null, leads: null, out: null };

/**
 * The clients to offer in a picker: every client but a record that only carries an open lead's quote. The same array
 * comes back while nothing changes (and the very same `clients` when no lead has a quote record), so pages' memos hold.
 * @param {object[]} clients
 * @param {object[]} leads
 * @returns {object[]}
 */
export function pickableClients(clients, leads) {
  const list = clients || [];
  if (last.clients === list && last.leads === leads) return last.out;
  const quoteOnly = quoteOnlyProfiles(leads);
  const out = quoteOnly.size ? list.filter((p) => !quoteOnly.has(p.id)) : list;
  last = { clients: list, leads, out };
  return out;
}

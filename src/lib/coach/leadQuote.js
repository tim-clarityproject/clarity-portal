// A lead stays a lead when sent a quote (cycle 6, h9 item 7, B44; NEXT.md 8 Dec 04:25 answer 11; HubSpot sends a quote
// from the deal, and the contact becomes a customer only when the deal is won). An agreement needs a client record
// (061's check), so Send [name] a quote makes one quietly and names it on the lead (`coach_leads.quote_profile_id`,
// migration 136). While the lead isn't won that record is not yet a client: the Clients list leaves it out, its page
// opens the lead, and once the quote is accepted the lead's page offers "Make [name] a client" (Mark as won, joined to
// that same record, so nothing is made twice). Before 136 the old way stands: the lead becomes a client first.

import { leadFirst, leadPerson } from './leadWho.js';

/** Is this lead open (not won, not merged away)? */
const openLead = (l) => Boolean(l && !l.won_at && !l.won_profile_id && !l.merged_into);

/**
 * The ids of client records that carry an open lead's quote: not yet clients, so the Clients list leaves them out.
 * @param {object[]} leads
 * @returns {Set<string>}
 */
export function quoteOnlyProfiles(leads) {
  return new Set((leads || []).filter((l) => openLead(l) && l.quote_profile_id).map((l) => l.quote_profile_id));
}

/** The open lead whose quote this client record carries, or null. */
export function quoteLeadOf(leads, profileId) {
  if (!profileId) return null;
  return (leads || []).find((l) => openLead(l) && l.quote_profile_id === profileId) || null;
}

/**
 * The client record made for a lead's quote: the lead's own details, the same shape Mark as won makes (crm.js's
 * wonPlan), so Mark as won joins it later without changing anything.
 */
export function quoteProfileFor(lead, { id, mobile = null, userId = null } = {}) {
  return {
    id, coach_id: lead.coach_id, user_id: null, name: leadPerson(lead)?.full || lead.name, email: lead.email || null, mobile, organisation_id: lead.organisation_id || null,
    job_title: lead.job_title || null, city: null, time_zone: lead.time_zone || null, frequent_traveller: false, referred_by: lead.referred_by || null,
    status: 'active', stage: 'starting', getting_started: {}, last_contact_on: lead.last_contact_on || null, invited_at: null, ended_on: null,
    merged_into: null, ...(userId ? { created_by: userId } : {}),
  };
}

/** Where an agreement's own pages lead back to: the lead's page while its record only carries a lead's quote. */
export function agreementHome(agreement, leads) {
  if (!agreement) return '/coach/clients';
  const lead = quoteLeadOf(leads, agreement.profile_id);
  if (lead) return `/coach/leads/${lead.id}`;
  if (agreement.profile_id) return `/coach/clients/${agreement.profile_id}`;
  if (agreement.organisation_id) return `/coach/organisations/${agreement.organisation_id}`;
  return '/coach/clients';
}

/** The builder's title: a quote is a quote, never "New agreement" (B44). */
export function builderTitle({ version = 1, asQuote = false } = {}) {
  if (version > 1) return `Version ${version}`;
  return asQuote ? 'New quote' : 'New agreement';
}

const ms = (t) => { const n = t ? Date.parse(String(t).replace(' ', 'T')) : NaN; return Number.isNaN(n) ? 0 : n; };

/**
 * Where a lead's quote stands, for the lead's page: its agreement, the newest quote, and whether it was accepted (or the
 * agreement signed, which only follows an accept on a lead's record).
 * @returns {{ agreement: object|null, quote: object|null, state: 'none'|'draft'|'sent'|'accepted' }}
 */
export function leadQuoteState({ lead, agreements = [], quotes = [], versions = [] }) {
  if (!openLead(lead) || !lead.quote_profile_id) return { agreement: null, quote: null, kind: null, state: 'none' };
  const mine = agreements.filter((a) => a.profile_id === lead.quote_profile_id).sort((a, b) => ms(b.created_at) - ms(a.created_at));
  const agreement = mine[0] || null;
  if (!agreement) return { agreement: null, quote: null, kind: null, state: 'none' };
  const quote = quotes.filter((q) => q.agreement_id === agreement.id).sort((a, b) => ms(b.created_at) - ms(a.created_at))[0] || null;
  const accepted = quote?.status === 'accepted' || agreement.status === 'signed';
  // Cycle 8 (14:22 §2, h9): New agreement from a lead carries no quote; it is sent and signed as an agreement, and the
  // signing makes the lead a client (148). Before 148 a signed one offers Make [name] a client, as an accepted quote.
  const asQuote = versions.some((v) => v && v.agreement_id === agreement.id && v.send_as === 'quote');
  if (!quote && !asQuote) return { agreement, quote, kind: 'agreement', state: agreement.status === 'signed' ? 'accepted' : agreement.status === 'sent' ? 'sent' : 'draft' };
  return { agreement, quote, kind: 'quote', state: accepted ? 'accepted' : quote && quote.status !== 'draft' ? 'sent' : 'draft' };
}

/** The lead page's line and action for its quote (B44). */
export function leadQuoteWords(lead, state, kind = 'quote') {
  const first = leadFirst(lead) || 'This lead';
  if (kind === 'agreement') {
    if (state === 'accepted') return { line: `${first} signed your agreement.`, action: `Make ${first} a client` };
    if (state === 'sent') return { line: `${first} hasn't signed yet. Signing makes them a client.`, action: null };
    if (state === 'draft') return { line: `Your agreement for ${first} isn't sent yet.`, action: null };
  }
  if (state === 'accepted') return { line: `${first} accepted your quote.`, action: `Make ${first} a client` };
  if (state === 'sent') return { line: `${first} hasn't accepted your quote yet.`, action: null };
  if (state === 'draft') return { line: `Your quote for ${first} isn't sent yet.`, action: null };
  return { line: null, action: null };
}

/** Mark as won's toast when the lead's quote record becomes the client (its agreement is already there). */
export const wonFromQuoteToast = (lead) => `Won. ${leadFirst(lead) || 'This lead'} is now a client.`;

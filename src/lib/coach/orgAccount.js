// An organisation that funds coaching, as its page shows it (follow-up 16, item 3; the HubSpot and Pipedrive pattern:
// a company, its people, its deals and its invoices on one page). Plain rules with no window, read by
// OrganisationPage.jsx and checked by tests/performance/org-account.test.mjs.
//
// Who is the organisation's: a client whose profile names it, or whose engagement it funds (098's
// engagements.organisation_id), so a client linked from the engagement form is listed even when their profile names
// another. What the page shows is only what the coach's own reads hold (the database decides); the client never sees
// any of it, and the organisation hears only what the sponsor promise says (agreements.md, the Privacy Policy).
import { shownInvoiceNumber } from '../billing/money.js';
import { moneyText } from '../agreements/currency.js';
import { sessionsLeft } from './model.js';
import { exclusionFor, exclusionsOf } from '../agreements/leftAgreement.js';

const live = (e) => e && e.status !== 'ended';

/**
 * The organisation's clients: [{ profile, engagement, agreementId }] in name order, each with the engagement it funds
 * (if any) and the agreement it sits under. Funded means (cycle 4, B26) an engagement that names it (098's
 * organisation_id, or an older engagement's "Funded by" words that are its name), or a person of its signed agreement
 * (a team programme's people, terms.team.people[].profileId): Harbour Rowing's running agreement funds Elena, Marcus
 * and Nina though their engagements are from before 098. `agreements` and `versions` are the coach's own reads.
 * `left` (C27-ELENA, 176): the agreement a person left and when ({ agreementId, on, invoicing, reference }), or null.
 */
export function orgClients({ orgId, orgName = '', clients = [], engagements = [], agreements = [], versions = [] }) {
  if (!orgId) return [];
  const name = String(orgName || '').trim().toLowerCase();
  const funded = new Map();
  for (const e of engagements) {
    if (!live(e) || !e.profile_id) continue;
    const names = e.organisation_id ? e.organisation_id === orgId : Boolean(name) && String(e.funded_by || '').trim().toLowerCase() === name;
    if (!names) continue;
    const had = funded.get(e.profile_id);
    if (!had || String(e.starts_on || '') > String(had.starts_on || '')) funded.set(e.profile_id, e);
  }
  // The people of the organisation's signed agreements, the newest agreement naming them.
  const underAgreement = new Map();
  const left = exclusionsOf(engagements);
  const leftFrom = new Map();
  const signed = (agreements || []).filter((a) => a && a.organisation_id === orgId && a.status === 'signed')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  for (const a of signed) {
    const v = (versions || []).filter((x) => x.agreement_id === a.id && (x.status === 'signed' || x.version === a.current_version))
      .sort((x, y) => (Number(y.version) || 0) - (Number(x.version) || 0))[0];
    for (const p of v?.terms?.team?.people || []) {
      if (!p?.profileId || underAgreement.has(p.profileId)) continue;
      // C27-ELENA (176): a person who left it is under it no more; their row says when, and how they're billed now.
      const x = exclusionFor(left, a.id, p.profileId);
      if (x) { if (!leftFrom.has(p.profileId)) leftFrom.set(p.profileId, { ...x, reference: a.reference || null }); continue; }
      underAgreement.set(p.profileId, a.id);
    }
  }
  // Funded through the agreement alone: their current engagement is the one it funds.
  const current = (profileId) => (engagements || []).filter((e) => live(e) && e.profile_id === profileId)
    .sort((a, b) => String(b.starts_on || '').localeCompare(String(a.starts_on || '')))[0] || null;
  return clients
    .filter((p) => p && !p.merged_into && p.status !== 'past' && (p.organisation_id === orgId || funded.has(p.id) || underAgreement.has(p.id)))
    .map((p) => {
      const engagement = funded.get(p.id) || (underAgreement.has(p.id) ? current(p.id) : null);
      const agreementId = engagement?.funding_agreement_id || underAgreement.get(p.id) || null;
      return { profile: p, engagement, agreementId, left: agreementId ? null : leftFrom.get(p.id) || null };
    })
    .sort((a, b) => a.profile.name.localeCompare(b.profile.name));
}

/**
 * Sessions used under the organisation's funding, one line a client: "6 of 10 sessions used", or "6 sessions used"
 * when the engagement isn't counted to a total (per session, ongoing). `held` comes from the engagement's own count.
 */
export function sessionsUsed(engagement, packs = []) {
  if (!engagement) return null;
  const s = sessionsLeft(engagement, packs);
  const held = Math.max(0, Number(engagement.sessions_held) || 0);
  if (s && s.total > 0) return { used: s.held, total: s.total, words: `${s.held} of ${s.total} ${s.total === 1 ? 'session' : 'sessions'} used` };
  return { used: held, total: null, words: `${held} ${held === 1 ? 'session' : 'sessions'} used` };
}

/** Sessions used across every funded engagement: the page's headline figure. */
export function sessionsUsedTotal(rows, packs = []) {
  return rows.reduce((n, r) => n + (sessionsUsed(r.engagement, packs)?.used || 0), 0);
}

const INVOICE_WORDS = { draft: 'Draft', sent: 'Sent', paid: 'Settled', void: 'Void', uncollectible: 'Written off' };
/**
 * The organisation's invoices, newest first: those addressed to it (settles_to 'organisation'), never a client's own.
 * Each row: { id, name, value, sub, to }.
 */
export function orgInvoices(invoices = [], orgId, { today = null } = {}) {
  if (!orgId) return [];
  return invoices
    .filter((i) => i && i.organisation_id === orgId && i.settles_to === 'organisation' && i.status !== 'void')
    .sort((a, b) => String(b.issued_on || b.created_at || '').localeCompare(String(a.issued_on || a.created_at || '')))
    .map((i) => {
      const overdue = i.status === 'sent' && i.due_on && today && i.due_on < today;
      return {
        id: i.id,
        name: shownInvoiceNumber(i) || 'Draft invoice',
        value: moneyText(Number(i.total_minor) || 0, i.currency || 'GBP'),
        sub: overdue ? 'Overdue' : INVOICE_WORDS[i.status] || 'Draft',
        to: `/coach/invoices/${i.id}`,
      };
    });
}

export { orgBillTo } from './orgBillTo.js';

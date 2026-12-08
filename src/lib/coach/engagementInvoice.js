// Invoicing from the engagement (follow-up 17, item 3; Tim, 7 Dec 2026: "packages up front, monthly, per session and
// organisation-billed all work from the engagement, without retyping amounts"). The Stripe Invoicing pattern: the
// portal drafts the invoice from what the engagement already says (its price a session, its currency, who pays, the
// sessions held), the coach reviews it, then sends it. Nothing is ever sent by itself.
//
// How a client is invoiced is picked once (Add a client's set-up, or Edit engagement; 100's engagements.invoicing):
//   up_front      a package up front: one invoice for every session of a set number of sessions;
//   monthly       one invoice a month for the sessions held that month (each session its own line);
//   per_session   an invoice for each session once it's held;
//   organisation  one invoice a month to the funding organisation's billing contact (098's orgBillTo).
// A session that counts as used is billed (held, a no-show, a late cancellation not waived: day.js's sessionCounts);
// one already on a live invoice is never offered again (065's invoice_sources), and a package invoiced up front is
// known by its invoice's engagement_id (101). A client whose signed agreement is running is invoiced by that agreement's
// own schedule (agreements rule 12), so no engagement draft is made for them: nothing is invoiced twice.
// Plain rules with no window: tests/performance/engagement-invoice.test.mjs.
import { dayIn, dayKeyWords } from '../time/index.js';
import { moneyText } from '../agreements/currency.js';

export const INVOICING = Object.freeze([
  { value: 'up_front', label: 'A package up front' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'per_session', label: 'Per session' },
  { value: 'organisation', label: 'Billed to the organisation' },
]);
/** One line under the choice, saying what the portal will draft. */
export const INVOICING_LINES = Object.freeze({
  up_front: 'One invoice for the whole package, drafted for you to send.',
  monthly: 'One invoice a month for the sessions held, drafted for you to send.',
  per_session: 'An invoice drafted after each session is held.',
  organisation: 'One invoice a month for the sessions held, drafted to the organisation’s billing contact.',
});

/**
 * The ways a kind can be invoiced: a package up front needs a set number of sessions; billed to the organisation needs
 * an organisation funding it; pro bono isn't invoiced. With an organisation funding it, every invoice goes to the
 * organisation whichever way is chosen.
 */
export function invoicingOptions(kind, funder = 'self') {
  if (kind === 'pro_bono') return [];
  return INVOICING.filter((o) => (o.value !== 'up_front' || kind === 'sessions') && (o.value !== 'organisation' || funder === 'org'));
}

/** The first thing missing for the way chosen, as { at, line }, or null (not chosen is fine: it can be done later). */
export function invoicingProblem({ invoicing, kind, sessions = null, price = null, funder = 'self' }) {
  if (!invoicing) return null;
  if (!invoicingOptions(kind, funder).some((o) => o.value === invoicing)) {
    return { at: 'invoicing', line: invoicing === 'organisation' ? 'Choose the organisation that pays to bill it.' : 'Choose how they’re invoiced to carry on.' };
  }
  if (!(Number.isInteger(price) && price > 0)) return { at: 'price', line: 'Type the price of a session to carry on.' };
  if (invoicing === 'up_front' && !(Number.isInteger(sessions) && sessions >= 1)) return { at: 'sessions', line: 'Choose how many sessions to carry on.' };
  return null;
}

const counted = (s) => Boolean(s) && (s.outcome === 'held' || s.outcome === 'no_show' || (s.outcome === 'late_cancel' && !s.waived));
const lineWord = (s) => (s.outcome === 'no_show' ? 'Coaching session (missed)' : s.outcome === 'late_cancel' ? 'Coaching session (cancelled late)' : 'Coaching session');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (dayKey) => MONTHS[Number(String(dayKey).slice(5, 7)) - 1] || '';
const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- what Stripe already billed (cycle 4, B12)
// An invoice brought in from Stripe (097's source 'stripe_history', scripts/import-stripe-history.mjs) has no session
// link: it bills a period. It covers every session held up to the last day it names: its issue day, or a line's
// period end when Stripe gave one (the import keeps it as the line's period_end). So a session inside a period already
// billed in Stripe is never drafted again. A void or draft one bills nothing.
const dayKey = (v) => (v ? String(v).slice(0, 10) : null);
const imported = (i) => Boolean(i) && i.source === 'stripe_history' && i.status !== 'void' && i.status !== 'draft';

/**
 * The imported Stripe invoices that bill this engagement's payer: the client's own; with an organisation funding it,
 * the organisation's and those of every client it funds (an organisation's Stripe customer may have been paired with
 * any one of them).
 */
export function stripeHistoryOf({ engagement, invoices = [], engagements = [] }) {
  const e = engagement;
  if (!e) return [];
  const org = e.organisation_id || null;
  const people = new Set(org ? (engagements || []).filter((x) => x && x.organisation_id === org && x.profile_id).map((x) => x.profile_id) : []);
  if (e.profile_id) people.add(e.profile_id);
  return (invoices || []).filter((i) => imported(i) && ((i.profile_id && people.has(i.profile_id)) || (org && i.organisation_id === org)));
}

/** The last day the imported Stripe invoices bill (a day key), or null when there are none. */
export function stripeCoveredTo(args) {
  let last = null;
  for (const i of stripeHistoryOf(args)) {
    for (const d of [dayKey(i.issued_on), ...(Array.isArray(i.lines) ? i.lines.map((l) => dayKey(l?.period_end)) : [])]) {
      if (d && (!last || d > last)) last = d;
    }
  }
  return last;
}

/**
 * What Stripe says the payer has settled, from the imported invoices: { amounts: [{ currency, minor }], since } with
 * `since` the first imported invoice's day, or null with nothing settled.
 */
export function stripePaid(args) {
  const by = new Map();
  let since = null;
  for (const i of stripeHistoryOf(args)) {
    const minor = Number(i.paid_minor) || 0;
    if (minor <= 0) continue;
    const c = i.currency || 'GBP';
    by.set(c, (by.get(c) || 0) + minor);
    const d = dayKey(i.issued_on);
    if (d && (!since || d < since)) since = d;
  }
  if (!by.size) return null;
  return { amounts: [...by.entries()].map(([currency, minor]) => ({ currency, minor })), since };
}

/** "Harbour Rowing has paid £9,000 since February, from Stripe." (the year only outside today's). */
export function stripePaidWords(paid, payer, today = '') {
  if (!paid) return null;
  const money = paid.amounts.map((a) => moneyText(a.minor, a.currency)).join(' and ');
  const month = paid.since ? `${monthOf(paid.since)}${paid.since.slice(0, 4) !== String(today || '').slice(0, 4) ? ` ${paid.since.slice(0, 4)}` : ''}` : '';
  return `${payer} has paid ${money}${month ? ` since ${month}` : ''}, from Stripe.`;
}

/**
 * The sessions of this engagement that count as used and aren't billed yet, oldest first. Billed means on a live
 * portal invoice (065's invoice_sources), or held inside a period an imported Stripe invoice covers (B12). From
 * "Invoiced from" on (105's invoiced_from; none set, every session), plus the earlier ones the coach ticked in the
 * one-time offer (earlier_invoiced). `zone` is the coach's: each session's day is read there.
 */
export function sessionsToBill({ engagement, sessions = [], sources = [], invoices = [], engagements = [], zone = 'Europe/London' }) {
  const e = engagement;
  if (!e) return [];
  const taken = new Set((sources || []).filter((x) => x.session_id && !x.released_at).map((x) => x.session_id));
  const from = dayKey(e.invoiced_from);
  const earlier = new Set(Array.isArray(e.earlier_invoiced) ? e.earlier_invoiced : []);
  const covered = stripeCoveredTo({ engagement: e, invoices, engagements });
  const dayOf = (x) => dayIn(zone, new Date(x.starts_at));
  return (sessions || []).filter((x) => counted(x) && !taken.has(x.id)
    // A session booked under this engagement is its own whenever it was; one with no engagement is the client's coaching
    // from the day the engagement starts (an older one belonged to whatever came before).
    && (x.engagement_id ? x.engagement_id === e.id
      : x.profile_id && x.profile_id === e.profile_id && (x.kind || 'coaching') === 'coaching' && (!e.starts_on || String(x.starts_at) >= String(e.starts_on)))
    && (!covered || dayOf(x) > covered)
    && (!from || dayOf(x) >= from || earlier.has(x.id)))
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
}

/**
 * The one-time offer (B12): once invoicing is switched on, the sessions held before "Invoiced from" that no invoice
 * covers (a portal one or an imported Stripe one), none ticked, with what Stripe says the payer has settled. Null when
 * there's nothing to offer, the offer was answered (earlier_invoiced kept), or the engagement isn't invoiced by session.
 * { sessions: [{ id, day, outcome }], paid, payer }.
 */
export function earlierOffer({ engagement, sessions = [], sources = [], invoices = [], engagements = [], agreements = [], zone = 'Europe/London', payer = '' }) {
  const e = engagement;
  if (!e || !e.invoicing || e.invoicing === 'up_front' || e.status === 'ended' || e.kind === 'pro_bono') return null;
  const from = dayKey(e.invoiced_from);
  if (!from || Array.isArray(e.earlier_invoiced)) return null;
  if ((e.profile_id && agreementBills(agreements, e.profile_id)) || sponsorBills(agreements, e)) return null;
  const list = sessionsToBill({ engagement: { ...e, invoiced_from: null, earlier_invoiced: null }, sessions, sources, invoices, engagements, zone })
    .map((x) => ({ id: x.id, day: dayIn(zone, new Date(x.starts_at)), outcome: x.outcome }))
    .filter((x) => x.day < from);
  if (!list.length) return null;
  return { sessions: list, paid: stripePaid({ engagement: e, invoices, engagements }), payer };
}

/** Whether this client's coaching is invoiced by a signed agreement that's running (its own schedule wins). */
export const agreementBills = (agreements, profileId) => (agreements || []).some((a) => a.profile_id === profileId && a.status === 'signed' && a.kind !== 'sponsor');
/** Whether an organisation's signed sponsor agreement bills this engagement on its own schedule. */
const sponsorBills = (agreements, e) => Boolean(e.funding_agreement_id) && (agreements || []).some((a) => a.id === e.funding_agreement_id && a.status === 'signed');

/**
 * Every invoice drafted from one engagement and waiting for the coach: a list of
 * { key, engagementId, profileId, organisationId, payer, currency, unitMinor, lines, whatFor, sessionIds, totalMinor, day, month, over }.
 * `lines` are New invoice's shape ({ description, quantity, unitMinor }), ready for the server's one-off invoice.
 * `today` is the coach's day key and `zone` their zone (each session's day is read there).
 */
export function engagementDrafts({ engagement, sessions = [], sources = [], invoices = [], agreements = [], engagements = [], today, zone = 'Europe/London', clientName = '' }) {
  const e = engagement;
  if (!e || !e.invoicing || e.status === 'ended' || e.kind === 'pro_bono') return [];
  const unit = Number(e.price_minor);
  if (!Number.isInteger(unit) || unit <= 0) return [];
  if ((e.profile_id && agreementBills(agreements, e.profile_id)) || sponsorBills(agreements, e)) return [];
  const currency = e.currency || 'GBP';
  const toOrg = e.invoicing === 'organisation' || Boolean(e.organisation_id);
  const base = { invoicing: e.invoicing, engagementId: e.id, profileId: e.profile_id || null, organisationId: toOrg ? e.organisation_id || null : null, payer: toOrg ? 'organisation' : 'client', currency, unitMinor: unit };
  if (toOrg && !e.organisation_id) return [];
  const dayOf = (x) => dayIn(zone, new Date(x.starts_at));
  // Cycle 3, B13: billed to an organisation, each line still names who was coached ("Elena Vasquez: Coaching session,
  // Mon 2 Nov 2026"), as a consultancy's invoice to a company names the person each line was for.
  const who = toOrg && String(clientName || '').trim() ? `${String(clientName).trim()}: ` : '';

  if (e.invoicing === 'up_front') {
    const n = Number(e.sessions_total);
    if (!Number.isInteger(n) || n < 1) return [];
    const already = (invoices || []).some((i) => i.engagement_id === e.id && i.status !== 'void');
    if (already) return [];
    const words = s(n, 'coaching session', 'coaching sessions');
    return [{ ...base, key: `eng:${e.id}:package`, lines: [{ description: `${who}${e.name ? `${e.name}: ${words}` : words}`, quantity: n, unitMinor: unit }],
      whatFor: words, sessionIds: [], totalMinor: n * unit, day: e.starts_on || today, month: null, over: true }];
  }

  const list = sessionsToBill({ engagement: e, sessions, sources, invoices, engagements, zone });
  if (!list.length) return [];
  if (e.invoicing === 'per_session') {
    return list.map((x) => {
      const day = dayOf(x);
      const when = dayKeyWords(day, { year: true, today });
      return { ...base, key: `eng:${e.id}:${x.id}`, lines: [{ description: `${who}${lineWord(x)}, ${when}`, quantity: 1, unitMinor: unit }],
        whatFor: `your coaching session on ${when}`, sessionIds: [x.id], totalMinor: unit, day, month: null, over: true };
    });
  }
  // Monthly, and billed to the organisation: the month's sessions on one invoice, each its own line (one line of all of
  // them past New invoice's 20 lines).
  const byMonth = new Map();
  for (const x of list) {
    const m = dayOf(x).slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(x);
  }
  return [...byMonth.entries()].map(([m, xs]) => {
    const lines = xs.length <= 20
      ? xs.map((x) => ({ description: `${who}${lineWord(x)}, ${dayKeyWords(dayOf(x), { year: true, today })}`, quantity: 1, unitMinor: unit }))
      : [{ description: `${who}${s(xs.length, 'coaching session', 'coaching sessions')} in ${monthOf(`${m}-01`)}`, quantity: xs.length, unitMinor: unit }];
    return { ...base, key: `eng:${e.id}:${m}`, lines, whatFor: `${monthOf(`${m}-01`)}’s coaching`, sessionIds: xs.map((x) => x.id),
      totalMinor: xs.length * unit, day: dayOf(xs.at(-1)), month: m, over: m < String(today || '').slice(0, 7) };
  });
}

/**
 * Who a draft is drafted for (cycle 3, B13): the payer, as Stripe and Xero name the customer. Billed to an organisation,
 * the organisation's name ("Invoice ready for Harbour Rowing"); otherwise the client's.
 */
export function draftPayerName(d, { clientName = '', organisations = [] } = {}) {
  if (d?.payer === 'organisation') {
    const org = (organisations || []).find((o) => o.id === d.organisationId);
    if (org?.name) return org.name;
  }
  return clientName;
}

/** Needs you's title and line for a draft: "Invoice ready for Ellis", "2 coaching sessions in December, £300". */
export function draftWords(d, name) {
  const total = moneyText(d.totalMinor, d.currency);
  const n = d.sessionIds.length;
  if (!n) return { title: `Invoice ready for ${name}`, line: `${d.whatFor[0].toUpperCase()}${d.whatFor.slice(1)} up front, ${total}` };
  if (d.month) return { title: `Invoice ready for ${name}`, line: `${s(n, 'coaching session', 'coaching sessions')} in ${monthOf(`${d.month}-01`)}${d.over ? '' : ' so far'}, ${total}` };
  return { title: `Invoice ready for ${name}`, line: `${d.lines[0].description}, ${total}` };
}

/** The server's one-off ask for a draft (New invoice's shape, with the engagement and its sessions so each is billed once). */
export function oneOffAsk(d, { due = 'in_14', send = false } = {}) {
  return {
    whatFor: d.whatFor, currency: d.currency, due, send,
    lines: d.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitMinor: l.unitMinor })),
    profileId: d.profileId, organisationId: d.organisationId, engagementId: d.engagementId, sessionIds: d.sessionIds,
  };
}

// Setting the scene for the booking, invoicing, to-do and time-zone sets: the client is put in through the stand-in's
// REST as the coach, exactly as Add client saves one (ClientPanels.jsx), with the zone and organisation right, so these
// sets measure their own job and nothing of Add client's. Not counted as steps (the Add client set counts those).
//
// On `next` (follow-up 17, item 3) an invoice is drafted from the engagement, so for the invoicing set the scene also
// holds what Add client's set-up would have kept: the engagement with how they're invoiced, its price and currency, the
// organisation that pays (with its billing email, 098) and, for the ways that bill held sessions, the sessions held.
// Only the ways the engagement form offers are set up here; the others are invoiced by hand (invoice.mjs says so).
import { randomUUID } from 'node:crypto';

const coachRows = new Map();
async function coachOf(rest, userId) {
  if (!coachRows.has(userId)) coachRows.set(userId, (await rest.get(`coaches?user_id=eq.${userId}&select=id,user_id`))[0]);
  return coachRows.get(userId);
}
const orgIds = new Map();
async function organisationId(rest, userId, name, api, billingEmail = null) {
  const k = `${api}|${name}`;
  if (orgIds.has(k)) return orgIds.get(k);
  const p = (async () => {
    const found = await rest.get(`organisations?name=eq.${encodeURIComponent(name)}&select=id,billing_email`);
    if (found[0]) {
      if (billingEmail && !found[0].billing_email) await rest.patch(`organisations?id=eq.${found[0].id}`, { billing_email: billingEmail });
      return found[0].id;
    }
    return (await rest.post('organisations', { id: randomUUID(), name, created_by: userId, ...(billingEmail ? { billing_email: billingEmail } : {}) }))[0].id;
  })();
  orgIds.set(k, p);
  return p;
}

// The invoicing set's billing patterns the engagement form offers (engagementInvoice.js's INVOICING).
// Cycle 5, F17.3 (114): instalments, a deposit then the rest, each month in advance, and split invoices (monthly, half
// each to the organisation and the client) are the engagement's own too.
export const DRAFTED = {
  upfront_full: 'up_front', monthly_arrears: 'monthly', per_session_after: 'per_session', org_billed: 'organisation',
  instalments: 'instalments', deposit_then_rest: 'deposit', monthly_advance: 'monthly_advance', split_invoices: 'monthly',
};
const KIND_FOR = { up_front: 'sessions', monthly: 'ongoing', per_session: 'pay_as_you_go', organisation: 'ongoing', instalments: 'sessions', deposit: 'sessions', monthly_advance: 'ongoing' };
const inAMonth = () => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

/** The sessions held that a monthly, per-session or organisation invoice bills (today, before now), as the coach marked them. */
export async function heldSessions(rest, { coachId, profileId, n, startsOn = null }) {
  const out = [];
  // An engagement that starts later (the 15th of next month) has its first session held on that day, at 10:00 and on.
  const from = startsOn && startsOn > today() ? new Date(`${startsOn}T10:00:00Z`).getTime() + (n + 2) * 3600000 : Date.now();
  // Never before the engagement's first day (cycle 4, the driver artefact): just after midnight UTC "2 hours ago" was
  // yesterday, before an engagement starting today (and before 105's Invoiced from), so nothing was drafted. Then the
  // sessions sit a few minutes into the day instead, still before now. UTC midnight is inside the London day all year.
  const first = Date.parse(`${startsOn && startsOn > today() ? startsOn : today()}T00:00:00Z`);
  for (let i = 0; i < n; i += 1) {
    const back = from - (2 + i) * 3600000;
    const at = new Date(back >= first ? back : Math.min(first + (n - i) * 60000, Date.now() - (i + 1) * 30000));
    const [row] = await rest.post('coach_sessions', { id: randomUUID(), coach_id: coachId, profile_id: profileId, kind: 'coaching', starts_at: at.toISOString(), minutes: 60, place: 'Zoom', outcome: 'held' });
    out.push(row);
  }
  return out;
}

export default async function client({ s, rest, coachId, state, api }) {
  const f = s.facts;
  const v = s.values;
  const coach = await coachOf(rest, coachId);
  state.coach = coach;
  // B396: an organisation of the scenario's own has a billing email of its own too (its number kept, "…s5").
  const billing = (name) => `accounts.${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@example.com`;
  const org = f.organisation ? await organisationId(rest, coachId, f.organisation, api, billing(f.organisation)) : null;
  const id = randomUUID();
  const [row] = await rest.post('client_profiles', {
    id, coach_id: coach.id, user_id: null, name: f.person.name, email: f.person.email, organisation_id: org, time_zone: f.place.zone,
    frequent_traveller: Boolean(f.place.away), referred_by: null, status: 'active', getting_started: {}, created_by: coachId,
  });
  state.clientId = row.id;
  state.profile = row;
  state.organisationId = org;

  // B396 (cycle 32): a sponsor that funds the client is one of the coach's organisations, with its billing email, as an
  // organisation that employs them is (the sponsor was shared by name before, so only the first scenario of each made it
  // in New invoice). Its billing profile's currency is the invoicing driver's (invoice.mjs, as for an organisation).
  if (s.job === 'invoicing' && v.payer === 'sponsor' && f.sponsor && !DRAFTED[v.pattern]) await organisationId(rest, coachId, f.sponsor, api, billing(f.sponsor));

  if (s.job === 'invoicing' && DRAFTED[v.pattern]) {
    const invoicing = DRAFTED[v.pattern];
    // Who funds it: the organisation (or the sponsor, an organisation of its own) for an organisation or sponsor payer.
    const funder = v.payer === 'sponsor' ? await organisationId(rest, coachId, f.sponsor, api, billing(f.sponsor)) : ['organisation', 'split'].includes(v.payer) ? org : null;
    state.funderName = v.payer === 'sponsor' ? f.sponsor : ['organisation', 'split'].includes(v.payer) ? f.organisation : null;
    state.funderEmail = state.funderName ? billing(state.funderName) : null;
    const kind = KIND_FOR[invoicing];
    const [e] = await rest.post('engagements', {
      id: randomUUID(), coach_id: coach.id, profile_id: row.id, kind, sessions_total: kind === 'sessions' ? 10 : null, default_minutes: 60,
      every_weeks: kind === 'ongoing' ? 2 : null, starts_on: today(), price_minor: f.money.sessionPrice * 100, currency: f.money.currency, invoicing,
      organisation_id: funder, funded_by: funder ? state.funderName : null, status: 'active',
      ...(invoicing === 'instalments' ? { instalments: 3 } : {}), ...(invoicing === 'deposit' ? { deposit_percent: 30, rest_due_on: inAMonth() } : {}),
      ...(invoicing === 'monthly_advance' ? { sessions_a_month: 3 } : {}), ...(v.payer === 'split' ? { split_percent: 50 } : {}),
    });
    state.engagement = e;
    if (['monthly', 'per_session', 'organisation'].includes(invoicing)) state.held = await heldSessions(rest, { coachId: coach.id, profileId: row.id, n: invoicing !== 'per_session' && v.lines === 'several' ? 2 : 1 });
  }

  // Booking (item 61, cycle 5; 118): the client's engagement, as Add client's set-up keeps it (that set counts those
  // steps), says how long their sessions are and where: a phone client's number, an in-person client's place. Book a
  // call then offers exactly those. Kept as the engagement form saves it: one length is default_minutes alone.
  if (s.job === 'booking') {
    const minutes = Number(v.length) || 60;
    const mode = v.mode || 'zoom';
    const [e] = await rest.post('engagements', {
      id: randomUUID(), coach_id: coach.id, profile_id: row.id, kind: 'pay_as_you_go', default_minutes: minutes, starts_on: today(), status: 'active',
      place_kind: mode, place: mode === 'phone' ? (f.person.mobile || '+447700900123') : mode === 'in_person' ? 'Saltash Rowing Club boathouse' : null,
    });
    state.engagement = e;
  }
}
export { coachOf, organisationId };

import { isZone } from '../time/index.js';
import { placeLabel } from './places.js';
import { kindOf } from './terms.js';
import { gbpValue } from './fx.js';
import { CURRENCY } from './currency.js';
import { momentumWeeks, rhythmOf } from './endDate.js';
import { recount } from './questions.js';

// New agreement made from the client's engagement (cycle 3, C-setup; Claude's ruling of 7 Dec, 20:35: "fewer steps comes
// from not asking twice"). The engagement Add a client set up already says who pays, in which currency, how long the
// sessions are and how often, and the client's record says where they are; the agreement is filled from them and
// linked to the engagement (104's agreements.engagement_id), so it is one piece of coaching, never a second record.
// What was carried is kept on the terms (`carried`), and the questionnaire doesn't ask it again (questionKeys): the
// client's place is changed on their record, the currency and who pays on the engagement. Plain rules, no window or
// database: tests/performance/setup-carry.test.mjs.

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** The client's newest engagement still running (not ended, not pro bono), or null. */
export function engagementFor(engagements = [], profileId) {
  return (engagements || [])
    .filter((e) => e && e.profile_id === profileId && e.status !== 'ended' && e.kind !== 'pro_bono')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
}

/**
 * The currency the coaching is priced in (SC1): the engagement's, then the funding organisation's billing profile's,
 * else pounds. Returns { currency, known } (known: it came from a record, so it isn't asked again).
 */
export function carriedCurrency({ engagement = null, billingRow = null } = {}) {
  const ok = (c) => Boolean(c) && Boolean(CURRENCY[c]);
  if (ok(engagement?.currency)) return { currency: engagement.currency, known: true };
  if (ok(billingRow?.currency)) return { currency: billingRow.currency, known: true };
  return { currency: 'GBP', known: false };
}

const RHYTHM_OF_WEEKS = { 1: 'Weekly', 2: 'Every 2 weeks', 4: 'Monthly' };

/**
 * The terms filled from the engagement and the client's record. `o`: { engagement, profile, funder (the organisation
 * that funds, from engagement.organisation_id), billingRow (that organisation's billing profile, or null), rate (units
 * of the currency per £1, for the £ side of the limit) }. Returns the next terms with `carried` saying what came across.
 */
export function carryInto(t, { engagement = null, profile = null, funder = null, billingRow = null, rate = null } = {}) {
  const next = { ...t };
  const carried = { ...(t.carried || {}) };
  // Where the client is: their record's zone and the place picked with it (follow-up 16).
  if (profile && isZone(profile.time_zone)) {
    next.clientZone = profile.time_zone;
    next.basedIn = text(profile.time_zone_place) || placeLabel(profile.time_zone) || null;
    carried.zone = true;
  }
  if (!engagement) return { ...next, carried };
  carried.engagementId = engagement.id;
  // Who pays: the organisation that funds the engagement (which can be another than the client's employer), or the client.
  if (engagement.organisation_id && funder && funder.id === engagement.organisation_id) {
    next.funder = 'org';
    next.organisationId = funder.id;
    next.orgName = funder.name;
    next.fundedBy = funder.name;
    next.invoicesEmail = text(billingRow?.invoices_email) || text(funder.billing_email) || next.invoicesEmail || '';
    if (billingRow) {
      next.needsPO = Boolean(billingRow.needs_po);
      next.poAnswer = billingRow.needs_po ? (next.poNumber ? 'yes' : 'later') : 'no';
      next.dueDays = [14, 30, 60].includes(Number(billingRow.terms_days)) ? Number(billingRow.terms_days) : next.dueDays;
    }
    next.offerUpfront = false;
    carried.payer = true;
  } else if (!engagement.organisation_id) {
    next.funder = 'self';
    next.fundedBy = null;
    carried.payer = true;
  }
  // The currency, priced in it from the start (never pounds first, then theirs).
  const cur = carriedCurrency({ engagement, billingRow: engagement.organisation_id ? billingRow : null });
  if (cur.known) {
    carried.currency = cur.currency;
    if (cur.currency !== (next.currency || 'GBP')) {
      next.currency = cur.currency;
      next.fxRate = null;
    }
    next.localMode = cur.currency === 'GBP' ? null : 'own';
    if (cur.currency !== 'GBP') next.gbpMinor = gbpValue(mainOf(next), cur.currency, rate) ?? next.gbpMinor ?? 0;
  }
  // How long and how often, where the engagement says (a set number of sessions, a fixed period, per session).
  if (Number(engagement.default_minutes) > 0) carried.minutes = Number(engagement.default_minutes);
  if (RHYTHM_OF_WEEKS[engagement.every_weeks]) carried.often = RHYTHM_OF_WEEKS[engagement.every_weeks];
  return withCarriedShape({ ...next, carried });
}

/** The session length and rhythm the engagement says, put back after a package fills the rest. */
export function withCarriedShape(t) {
  const c = t.carried || {};
  if (kindOf(t) !== 'sessions') return t;
  let next = t;
  if (c.minutes && Array.isArray(t.blocks) && t.blocks.length) {
    const n = t.blocks.reduce((s, b) => s + (Number(b?.n) || 0), 0) || 1;
    next = { ...next, blocks: [{ n, minutes: c.minutes }] };
  }
  if (c.often) next = { ...next, rhythm: rhythmOf(momentumWeeks(t.rhythm), c.often) };
  return recount(next);
}

function mainOf(t) {
  const k = kindOf(t);
  if (k === 'retainer') return Number(t.retainer?.feeMinor) || 0;
  if (k === 'oneoff') return Number(t.oneoff?.totalMinor) || 0;
  if (k === 'team') return Number(t.team?.totalMinor) || 0;
  if (k === 'hours') return Number(t.hours?.blockMinor) || 0;
  return t.priceMode === 'monthly' ? Number(t.monthlyMinor) || 0 : Number(t.totalMinor) || 0;
}

/** Whether the fee is asked in the client's own currency (carried from a record and not pounds). */
export const feeInTheirs = (t) => Boolean(t?.carried?.currency) && t.carried.currency !== 'GBP' && (t.currency || 'GBP') === t.carried.currency;

/** The questions the carried facts answer already: { tz, cur, local, payer, org }. */
export function answeredByRecords(t) {
  const c = t?.carried || {};
  return {
    tz: Boolean(c.zone) && Boolean(t.clientZone),
    cur: Boolean(c.currency),
    local: feeInTheirs(t),
    payer: Boolean(c.payer),
    org: Boolean(c.payer) && (t.funder !== 'org' || Boolean(t.organisationId)),
  };
}

/**
 * The version's money columns for a draft made from the engagement (061's check: a currency other than pounds always
 * has its fx_rate and fx_at). With today's rate (units per £1) the version is in the carried currency at that rate,
 * and the terms keep the rate too; without it the columns stay in pounds and the terms keep their currency, as
 * versionFields does, so the builder's first save with the rate sets both. Cycle 4: a draft in AUD made before the
 * rates had been read was refused, and New agreement never opened for an organisation's client.
 */
export function draftMoney(terms, unitsPerGbp, now = new Date()) {
  const c = terms?.currency || 'GBP';
  if (c !== 'GBP' && Number(unitsPerGbp) > 0) {
    const fx = Number(Number(unitsPerGbp).toFixed(6));
    return { terms: { ...terms, fxRate: fx }, columns: { currency: c, fx_rate: fx, fx_at: now.toISOString() } };
  }
  return { terms, columns: { currency: 'GBP', fx_rate: null, fx_at: null } };
}

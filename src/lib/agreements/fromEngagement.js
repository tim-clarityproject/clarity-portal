import { isZone, zoneCountry } from '../time/index.js';
import { placeLabel } from './places.js';
import { isPerSession, kindOf, MIN_TERMS, perSessionLine } from './terms.js';
import { gbpValue } from './fx.js';
import { CURRENCY, unitMinor } from './currency.js';
import { rhythmOf, suggestEnd } from './endDate.js';
import { recount } from './questions.js';
import { keepTotal } from './pricing.js';
import { depositOfRow, hoursOf, isProBono, unitOfRow } from '../coach/engagementInvoice.js';

// New agreement made from the client's engagement (cycle 3, C-setup; Claude's ruling of 7 Dec, 20:35: "fewer steps comes
// from not asking twice"). The engagement Add a client set up already says who pays, in which currency, how long the
// sessions are and how often, and the client's record says where they are; the agreement is filled from them and
// linked to the engagement (104's agreements.engagement_id), so it is one piece of coaching, never a second record.
// What was carried is kept on the terms (`carried`), and the questionnaire doesn't ask it again (questionKeys): the
// client's place is changed on their record, the currency and who pays on the engagement. Plain rules, no window or
// database: tests/performance/setup-carry.test.mjs.

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** The client's newest engagement still running (not ended; pro bono too since 152, as it has its agreement), or null. */
export function engagementFor(engagements = [], profileId) {
  return (engagements || [])
    .filter((e) => e && e.profile_id === profileId && e.status !== 'ended')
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

// ---------------------------------------------------------------- the payer's own currency (cycle 4, B30)
// A club in Iowa settles in US dollars: the currency starts at the payer's own, read from where the payer is, as the
// portal already reads a country from a zone for public holidays and clock changes (src/lib/time's zoneCountry). The
// payer is the funding organisation (its billing profile's currency, then its country, the place picked for its zone,
// then its zone), else the client (their country, place, zone). An organisation with nothing to say where it is takes
// the client's (B31: one made in place takes the client's zone anyway). Only the 15 currencies an agreement can be in.

/** ISO countries to their currency, for the 15 (currency.js), the euro area in full. */
const ISO_CURRENCY = Object.freeze({
  GB: 'GBP', IM: 'GBP', JE: 'GBP', GG: 'GBP', US: 'USD', PR: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', LI: 'CHF', AE: 'AED',
  SG: 'SGD', HK: 'HKD', SE: 'SEK', NO: 'NOK', DK: 'DKK', ZA: 'ZAR', JP: 'JPY',
  ...Object.fromEntries(['IE', 'FR', 'DE', 'ES', 'IT', 'NL', 'BE', 'AT', 'FI', 'PT', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR', 'MC', 'AD', 'SM', 'VA'].map((c) => [c, 'EUR'])),
});
// A country written out in a place ("Dubai, United Arab Emirates", the agreement's older list) read as its letters.
const NAMED_COUNTRY = Object.freeze({ 'united kingdom': 'GB', uk: 'GB', usa: 'US', 'united states': 'US', canada: 'CA', australia: 'AU', 'new zealand': 'NZ',
  switzerland: 'CH', 'united arab emirates': 'AE', uae: 'AE', singapore: 'SG', 'hong kong': 'HK', sweden: 'SE', norway: 'NO', denmark: 'DK',
  'south africa': 'ZA', japan: 'JP', ireland: 'IE', france: 'FR', germany: 'DE', spain: 'ES', italy: 'IT', netherlands: 'NL', belgium: 'BE',
  austria: 'AT', finland: 'FI', portugal: 'PT', greece: 'GR', luxembourg: 'LU' });
/** The country a place picked reads as: "Dubuque, Iowa, US" → 'US', "Leeds, UK" → 'GB', "Dubai, United Arab Emirates" → 'AE'. */
export function placeCountry(place) {
  const last = String(place || '').split(',').pop().trim();
  if (!last || !String(place).includes(',')) return NAMED_COUNTRY[last.toLowerCase()] || null;
  if (/^[A-Z]{2}$/.test(last)) return last === 'UK' ? 'GB' : last;
  return NAMED_COUNTRY[last.toLowerCase()] || null;
}
/** The currency a record's place says: { country, time_zone_place, time_zone } (a client's or an organisation's), or null. */
export function currencyOfPlace(r) {
  if (!r) return null;
  for (const country of [r.country, placeCountry(r.time_zone_place), isZone(r.time_zone) ? zoneCountry(r.time_zone) : null]) {
    if (!country) continue;
    // A country outside the 15 has no currency to start from: the coach's own pounds then.
    return ISO_CURRENCY[country] || null;
  }
  return null;
}
/**
 * The payer's own currency (B30): with an organisation funding, its billing profile's, else its place's, else the
 * client's place's; a client paying, their place's. Null when nothing says (the coach's own pounds then).
 */
export function payerCurrency({ funder = null, billingRow = null, profile = null } = {}) {
  const ok = (c) => (c && CURRENCY[c] ? c : null);
  if (funder) return ok(billingRow?.currency) || currencyOfPlace(funder) || currencyOfPlace(profile);
  return currencyOfPlace(profile);
}

const RHYTHM_OF_WEEKS = { 1: 'Weekly', 2: 'Every 2 weeks', 4: 'Monthly' };
// How the engagement is invoiced, as the agreement settles it (engagementInvoice.js's INVOICING; questions.js's settle).
const SETTLE_OF = Object.freeze({ up_front: 'full', monthly: 'equal', organisation: 'equal', per_session: 'delivered', instalments: 'equal', monthly_advance: 'equal', deposit: 'deposit' });
/** The agreement's kind an engagement is made into: a set number of sessions or a fixed period, set sessions; ongoing or per session, a retainer. */
// 152 (cycle 23): a monthly retainer is the builder's retainer (in 6-month terms, renewing), a block of hours its block
// of hours, a workshop its one-off piece of work; an older pro bono row is ongoing coaching.
export function agreementKindFor(engagement) {
  const k = engagement?.kind;
  if (k === 'sessions' || k === 'fixed_period') return 'sessions';
  if (k === 'ongoing' || k === 'pay_as_you_go' || k === 'retainer' || k === 'pro_bono') return 'retainer';
  if (k === 'hours') return 'hours';
  if (k === 'workshop') return 'oneoff';
  return null;
}

/**
 * The terms filled from the engagement and the client's record. `o`: { engagement, profile, funder (the organisation
 * that funds, from engagement.organisation_id), billingRow (that organisation's billing profile, or null), rate (units
 * of the currency per £1, for the £ side of the limit) }. Returns the next terms with `carried` saying what came across.
 */
export function carryInto(t, { engagement = null, profile = null, funder = null, billingRow = null, rate = null, today = null, keepStart = false } = {}) {
  const next = { ...t };
  // Carried afresh from the records as they are now (the check's Edit saves them, then carries again): nothing an
  // older carry said is kept once the records no longer say it.
  const { price: _p, priced: _pd, settle: _s, sessions: _n, months: _m, minutes: _mi, often: _o, currency: _c, payer: _py, engagementId: _e, place: _pl, instalments: _in, deposit: _dp, ...kept } = t.carried || {};
  const carried = { ...kept };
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
  } else if (!engagement.organisation_id && String(engagement.funded_by || '').trim()) {
    // Cycle 6 (C5-4): funded by a name still waiting for the owner to add it (an associate's ask): never written as the
    // client paying. The organisation is named; which record it is stays the agreement's own question until it's there.
    next.funder = 'org';
    next.fundedBy = String(engagement.funded_by).trim();
    next.orgName = next.fundedBy;
    next.organisationId = null;
    next.offerUpfront = false;
    carried.payer = true;
  } else if (!engagement.organisation_id) {
    next.funder = 'self';
    next.fundedBy = null;
    carried.payer = true;
  }
  // Pro bono (152): nobody pays. The agreement is signed with no money in it (terms.js's isProBonoTerms).
  if (isProBono(engagement)) {
    next.funder = 'none';
    next.fundedBy = null;
    next.organisationId = null;
    next.offerUpfront = false;
    carried.payer = true;
    carried.proBono = true;
  }
  // The currency, priced in it from the start (never pounds first, then theirs): the engagement's, the funding
  // organisation's billing profile's, else the payer's own from where they are (B30), so it is never asked.
  const said = carriedCurrency({ engagement, billingRow: engagement.organisation_id ? billingRow : null });
  const own = said.known ? null : payerCurrency({ funder: engagement.organisation_id ? funder : null, billingRow, profile });
  const cur = said.known ? said : own ? { currency: own, known: true } : said;
  if (cur.known) {
    carried.currency = cur.currency;
    if (cur.currency !== (next.currency || 'GBP')) {
      next.currency = cur.currency;
      next.fxRate = null;
    }
    next.localMode = cur.currency === 'GBP' ? null : 'own';
  }
  // How long and how often, where the engagement says (a set number of sessions, a fixed period, per session).
  // The usual length only where the engagement asks it (a set number of sessions, per session): any other kind keeps the
  // database's 60 without anyone having said it, so the agreement asks it instead (openingQuestion).
  // Item 61 (118): an engagement saved since the form asks every kind its length (it then says its place too) carries it.
  if (Number(engagement.default_minutes) > 0 && (['sessions', 'pay_as_you_go'].includes(engagement.kind) || AGREEMENT_PLACE[engagement.place_kind])) carried.minutes = Number(engagement.default_minutes);
  if (RHYTHM_OF_WEEKS[engagement.every_weeks]) carried.often = RHYTHM_OF_WEEKS[engagement.every_weeks];
  // C5-5 (cycle 6): a set number of sessions booked "When they book" (no every_weeks) says how often too: as you agree,
  // so the agreement never asks "How often will you meet?" again (NEXT.md 8 Dec 04:25, answer 3: nothing the engagement
  // says is asked twice).
  else if (engagement.kind === 'sessions' && engagement.every_weeks == null) carried.often = 'As we agree';
  // Where the sessions are (118, item 61): the engagement's place, so the agreement never says Zoom for a phone client.
  if (AGREEMENT_PLACE[engagement.place_kind]) carried.place = AGREEMENT_PLACE[engagement.place_kind];
  // A set number of sessions is that many; a fixed period runs its months (NEXT.md 8 Dec 00:35, answer 1).
  if (engagement.kind === 'sessions' && Number(engagement.sessions_total) > 0) carried.sessions = Number(engagement.sessions_total);
  if (engagement.kind === 'fixed_period' && engagement.starts_on && engagement.ends_on) carried.months = nearestTerm(engagement.starts_on, engagement.ends_on);
  // The start the engagement says, unless it has already passed (the draft starts today then).
  if (!keepStart && engagement.starts_on && engagement.starts_on >= (today || next.startsOn || engagement.starts_on)) next.startsOn = engagement.starts_on;
  // The price it already holds is never asked again: the price of a session in its currency, and how it's invoiced.
  if (Number(engagement.price_minor) > 0 && CURRENCY[engagement.currency] && engagement.currency === (next.currency || 'GBP')) {
    // 131: in its own unit (a session's, a fixed period's package, an ongoing month's), so it's never read in another.
    carried.price = { minor: Number(engagement.price_minor), currency: engagement.currency, per: unitOfRow(engagement) };
  }
  if (SETTLE_OF[engagement.invoicing]) carried.settle = SETTLE_OF[engagement.invoicing];
  // Package plus extras (152): the price of an extra session, in the agreement's currency, as its rate beyond the package.
  if (Number(engagement.extra_price_minor) > 0 && engagement.currency === (next.currency || 'GBP')) next.beyondRateMinor = Number(engagement.extra_price_minor);
  else if (t.carried?.engagementId && !(Number(engagement.extra_price_minor) > 0)) next.beyondRateMinor = null;
  // Per session (SU, Claude 8 Dec 04:25 answer 3): a client who books when they like is not a retainer. The agreement
  // has no session count and no term, each session is invoiced after it's held, nothing is settled up front (so no 5%),
  // and either side ends it with notice.
  // Ongoing (cycle 8, 14:22 §2): rolling, with 30 days' notice either way and a minimum term picked (None to start).
  if (engagement.kind === 'ongoing' || engagement.kind === 'pro_bono') carried.ongoing = true;
  // A monthly retainer (152): its sessions a month; a block of hours its hours; a workshop its day and place.
  if (engagement.kind === 'retainer' && Number(engagement.sessions_a_month) > 0) carried.perMonth = Number(engagement.sessions_a_month);
  if (engagement.kind === 'hours' && hoursOf(engagement)) carried.hours = hoursOf(engagement);
  // B491 (cycle 36): an in-person workshop's typed place ("Lakeshore Rowing Club, Chicago") goes with it, so the agreement
  // says where, never only "In person".
  if (engagement.kind === 'workshop') {
    carried.workshop = { on: engagement.starts_on || null, name: String(engagement.name || '').trim() || null,
      where: engagement.place_kind === 'in_person' ? String(engagement.place || '').trim().slice(0, 200) || null : null };
  }
  // B438 (cycle 33): a workshop in instalments carries how many, so its agreement is settled the same way.
  if (engagement.kind === 'workshop' && engagement.invoicing === 'instalments' && [2, 3, 4, 6, 12].includes(Number(engagement.instalments))) carried.instalments = Number(engagement.instalments);
  // B452 (cycle 34): a workshop paid "A deposit, then the rest" carries the deposit the engagement drafts (the same
  // figure, depositOfRow) and the day the rest is due (its rest_due_on, else the workshop's day), so its agreement says
  // the deposit at signing, then the rest on that day, never "in full, up front".
  if (engagement.kind === 'workshop' && engagement.invoicing === 'deposit' && Number(engagement.price_minor) > 0) {
    const dep = depositOfRow(engagement, Number(engagement.price_minor));
    if (dep != null) carried.deposit = { minor: dep, restOn: String(engagement.rest_due_on || engagement.starts_on || '').slice(0, 10) || null };
  }
  if (engagement.kind === 'pay_as_you_go' && !kept.packageShape) {
    carried.perSession = true;
    carried.settle = 'delivered';
    next.offerUpfront = false;
    next.fullTerm = false;
  }
  // B571 and B574 (cycle 41): once a named package is picked, a later carry (the check's Edit of the record) keeps the
  // package's own price, blocks and way of settling, never the engagement's again.
  const shaped = withCarriedShape({ ...next, carried: kept.packageShape ? carriedForPackage(carried) : carried });
  if (cur.known && cur.currency !== 'GBP') shaped.gbpMinor = gbpValue(mainOf(shaped), cur.currency, rate) ?? (carried.price ? 0 : shaped.gbpMinor ?? 0);
  return shaped;
}

/**
 * The whole months from a start to an end (day keys), at least 1: a fixed period's own, and the months a set number of
 * sessions spans, so its month's share times its months is its whole price (never a 6-month term for 3½ months).
 */
export function nearestTerm(starts, ends) {
  const [y1, m1, d1] = String(starts).split('-').map(Number);
  const [y2, m2, d2] = String(ends).split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30;
  return Math.min(24, Math.max(1, Math.ceil(months - 0.1)));
}

const RETAINER_A_MONTH = { Weekly: 4, 'Every 2 weeks': 2, Monthly: 1 };
/**
 * B491 (cycle 36): a workshop with no name of its own. A workshop agreement is for one client (a team's is the team
 * kind), so never "A team workshop".
 */
export const WORKSHOP_NAME = 'A workshop';
/** A per-session agreement's name (SU), unless the coach gives it another. */
export const PER_SESSION_NAME = 'Coaching, session by session';
/** The minutes an older sessions line says ("Up to 2 a month, 60 minutes each": 60), else 60. */
const perSessionFrom = (t) => Number(/(\d+) minutes/.exec(String(t.retainer?.sessions || ''))?.[1]) || 60;
/** An engagement's place (118) as an agreement's: 'zoom', 'inperson' or 'phone'. */
const AGREEMENT_PLACE = { zoom: 'zoom', in_person: 'inperson', phone: 'phone' };
/**
 * B143 (NEXT.md 10 Dec 00:22 answer 2): a package picked after a per-session start is invoiced the package's own way, as
 * Stripe changes billing when the price changes. 8 Dec 04:25 answer 3's "after each session" was the default for a new
 * engagement; the later explicit pick wins. The carried facts lose the per-session settle (so withCarriedShape keeps the
 * package's way, and how it's settled is asked again at its Edit), and remember it (`settleWas`) so the check can say
 * "Invoicing changes to: …" on one line. Anything else carried stays.
 */
export function carriedForPackage(c) {
  if (!c) return c;
  // B571 (cycle 41; NEXT.md 11 Dec 05:22 answer 1): a named package's own blocks (Leadership Sprint: the first 90
  // minutes, then 60) win over the engagement's minutes, as its price does (B539), so withCarriedShape keeps them and
  // signing carries both lengths into session_lengths (B540). Kept on the carried facts, so a later carry keeps it too.
  // B574 (cycle 41; 05:22 answer 5): the package's own price wins for ongoing and monthly engagements too (B539's rule):
  // any price carried from the engagement (a session's, a month's, a package's) is dropped; how it's settled stays.
  if (!(c.perSession || c.settle === 'delivered')) {
    const { price: _p, ...kept } = c;
    return { ...kept, packageShape: true };
  }
  // B482 r (NEXT.md 10 Dec 12:22): the package's price wins (the coach picked the package, so that's what was agreed, as
  // Stripe uses the price you choose): the session price carried from the engagement no longer reprices it.
  const { perSession: _ps, settle: _s, price: _p, ...rest } = c;
  return { ...rest, settleWas: 'delivered', packageShape: true };
}

/**
 * What the engagement says, put back after a package fills the rest: the session length and rhythm, a set number of
 * sessions or a fixed period's months, how it's settled, and its price (withCarriedPrice, through recount).
 */
export function withCarriedShape(t) {
  const c = t.carried || {};
  const k = kindOf(t);
  if (c.place && k !== 'oneoff' && k !== 'hours') t = { ...t, place: c.place };
  if (k === 'retainer' && c.perSession) {
    const retainer = { ...(t.retainer || {}), perSession: true, invoice: 'delivered', sessions: perSessionLine(c.minutes || perSessionFrom(t)) };
    // Named for what it is, never a monthly retainer package's name (the run-through: "Leadership Sounding Board" read
    // as a retainer); a name the coach typed is kept.
    const coaching = !t.coaching || /Sounding Board|retainer/i.test(t.coaching) ? PER_SESSION_NAME : t.coaching;
    // B141 (cycle 30): a session's price is the engagement's, never a monthly package's fee (it filled C$1,940 a
    // session from the Sounding Board's £1,940 a month): with no price of its own in this currency, the box starts empty.
    const own = c.price && c.price.currency === (t.currency || 'GBP');
    return withCarriedPrice({ ...t, coaching, retainer: own ? retainer : { ...retainer, feeMinor: null }, offerUpfront: false, fullTerm: false, endsOn: null });
  }
  if (k === 'hours' && (c.hours || c.price || c.proBono)) {
    // A block of hours (152): the hours bought, the work it's for, and its rate and block from the engagement's price.
    const hours = { ...(t.hours || {}), work: String(t.hours?.work || '').trim() || 'Coaching sessions', ...(c.hours ? { hours: c.hours } : {}) };
    return withCarriedPrice({ ...t, hours, offerUpfront: false });
  }
  if (k === 'oneoff' && c.workshop) {
    // A workshop (152): its day, where, and what it is.
    // B438 (cycle 33): in instalments when its engagement is (the count carried), as Stripe's payment schedule; else as
    // it was ("before" to start). A count no longer carried (the engagement changed its way) drops back to up front.
    // B452 (cycle 34): a deposit then the rest when its engagement is (the deposit and the rest's day carried), settled
    // `after` with that deposit; up front when the engagement says so. A way the engagement no longer says (a deposit
    // or a count once carried) drops back to up front; one the coach picked in the builder, with nothing carried, stays.
    const parts = c.instalments || null;
    const dep = !parts && c.deposit ? c.deposit : null;
    const own = t.oneoff || {};
    const wasCarried = own.settle === 'equal' || (own.settle === 'after' && own.depositMinor != null);
    const was = wasCarried || c.settle === 'full' ? 'before' : own.settle;
    const { depositMinor: _dm, restOn: _ro, ...rest } = own;
    const inPerson = c.place === 'inperson';
    const oneoff = { ...rest, on: c.workshop.on || own.on || null, place: inPerson ? 'inperson' : 'zoom', where: inPerson ? c.workshop.where || own.where || null : null, settle: parts ? 'equal' : dep ? 'after' : was || 'before', instalments: parts,
      ...(dep ? { depositMinor: dep.minor, restOn: dep.restOn } : {}) };
    return withCarriedPrice({ ...t, work: c.workshop.name || (String(t.work || '').trim() && !/^Team Workshop$/i.test(t.work) ? t.work : WORKSHOP_NAME), oneoff, offerUpfront: false });
  }
  if (k === 'retainer') {
    let next = t;
    // Its length, and how many a month where the engagement says how often (else 2, asked: openingQuestion).
    if (c.minutes) {
      const n = c.perMonth || RETAINER_A_MONTH[c.often] || Number(/^Up to (\d+) a month/.exec(t.retainer?.sessions || '')?.[1]) || 2;
      const m = c.minutes || 60;
      next = { ...next, retainer: { ...(t.retainer || {}), sessions: `Up to ${n} a month, ${m} minutes${n > 1 ? ' each' : ''}` } };
    }
    if (c.settle) next = { ...next, retainer: { ...(next.retainer || {}), invoice: c.settle === 'delivered' ? 'delivered' : 'monthly' } };
    if (c.ongoing) next = { ...next, retainer: { ...(next.retainer || {}), ongoing: true, minMonths: MIN_TERMS.includes(Number(next.retainer?.minMonths)) ? Number(next.retainer.minMonths) : 0 }, fullTerm: false, endsOn: null };
    return withCarriedPrice(next);
  }
  if (k !== 'sessions') return t;
  let next = t;
  // B571: a package's own blocks stay as the package has them (the count is still the engagement's: recount).
  if (c.minutes && !c.packageShape && Array.isArray(t.blocks) && t.blocks.length) {
    const n = t.blocks.reduce((s, b) => s + (Number(b?.n) || 0), 0) || 1;
    next = { ...next, blocks: [{ n, minutes: c.minutes }] };
  }
  // How often the engagement says, with no momentum phase it didn't ask for (one can be added at the check's Change).
  if (c.often) next = { ...next, rhythm: rhythmOf(0, c.often) };
  if (c.months) next = { ...next, months: c.months };
  // A set number of sessions: the shortest term that holds them all (the count itself is the engagement's: recount).
  if (c.sessions) {
    const start = next.startsOn || '2027-01-04';
    next = { ...next, months: nearestTerm(start, suggestEnd(start, c.sessions, next.rhythm)) };
  }
  // A package named for its months ("Leadership Sprint, 3 months") says the months it now runs.
  if ((c.sessions || c.months) && /, \d+ months?$/.test(String(next.coaching || ''))) {
    next = { ...next, coaching: String(next.coaching).replace(/, \d+ months?$/, `, ${next.months} ${Number(next.months) === 1 ? 'month' : 'months'}`) };
  }
  // Settled as the engagement is invoiced; a package up front at its own price, so no up-front discount is added to it.
  if (c.settle) next = { ...next, settle: c.settle, ...(c.settle === 'full' && c.price ? { offerUpfront: false } : {}) };
  return recount(next);
}

/**
 * The engagement's price of a session, in the agreement's own unit (NEXT.md 8 Dec 00:35, answer 1): set sessions are
 * that price for each of their sessions (the whole package, its month's share shown), a retainer that price for each
 * session a month. Only while the agreement is in the price's currency; any other kind (a block of hours, a piece of
 * work, a team) keeps its own fee, asked. Called by recount, so a term, rhythm or length changed later reprices it.
 */
export function withCarriedPrice(t) {
  const p = t?.carried?.price;
  const k = kindOf(t);
  if (!p || p.currency !== (t.currency || 'GBP') || !PRICED_KINDS.includes(k)) return t;
  let next;
  if (k === 'hours') {
    // A block of hours (152): its hourly rate and the block's whole (the hours at the rate), or the block's own price.
    const hours = Number(t.carried?.hours) || Number(t.hours?.hours) || 0;
    const rate = p.per === 'hour' ? p.minor : hours > 0 ? Math.round(p.minor / hours) : 0;
    const block = p.per === 'hour' ? Math.round(p.minor * hours) : p.minor;
    next = { ...t, hours: { ...(t.hours || {}), rateMinor: rate, blockMinor: block } };
  } else if (k === 'oneoff') {
    next = { ...t, oneoff: { ...(t.oneoff || {}), totalMinor: p.minor } };
  } else if (k === 'retainer' && isPerSession(t)) {
    // Per session (SU): the fee is the price of one session, as the engagement says it.
    next = { ...t, retainer: { ...(t.retainer || {}), feeMinor: p.minor } };
  } else if (k === 'retainer' && p.per === 'month') {
    // An ongoing engagement's monthly price (131) is the retainer's fee as it is.
    next = { ...t, retainer: { ...(t.retainer || {}), feeMinor: p.minor } };
  } else if (k === 'retainer') {
    const n = Number(/Up to (\d+)/.exec(t.retainer?.sessions || '')?.[1]) || 2;
    next = { ...t, retainer: { ...(t.retainer || {}), feeMinor: p.minor * n } };
  } else {
    const n = (t.blocks || []).reduce((s, b) => s + Math.max(0, Math.floor(Number(b?.n) || 0)), 0) || 1;
    // A fixed period's package price (131) is the whole, whatever its sessions; else a session's price for each.
    const total = p.per === 'package' ? p.minor : p.minor * n;
    if (t.priceMode === 'monthly') {
      const unit = unitMinor(p.currency);
      next = keepTotal({ ...t, monthlyMinor: Math.round(total / (Number(t.months) || 6) / unit) * unit }, total);
    } else next = { ...t, totalMinor: total };
  }
  const after = mainOf(next);
  // The £ side (the check's "your £…"): from today's rate when the draft has it, else left for the rate to fill.
  if (p.currency === 'GBP') next.gbpMinor = after;
  else next.gbpMinor = Number(t.fxRate) > 0 ? gbpValue(after, p.currency, Number(t.fxRate)) : 0;
  return next;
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

/** Whether the terms take their price from the engagement (a set-sessions or retainer agreement in the price's currency). */
export const pricedByEngagement = (t) => {
  const p = t?.carried?.price;
  const k = kindOf(t);
  return Boolean(p) && p.currency === (t.currency || 'GBP') && PRICED_KINDS.includes(k);
};
/** The agreement kinds that take their price from the engagement (152: a block of hours and a workshop too). */
const PRICED_KINDS = ['sessions', 'retainer', 'hours', 'oneoff'];

/** The questions the carried facts answer already: { tz, cur, local, payer, org, fee, settle }. */
export function answeredByRecords(t) {
  const c = t?.carried || {};
  const k = kindOf(t);
  // Pro bono (152): there's no fee to ask.
  const fee = pricedByEngagement(t) || Boolean(c.proBono);
  return {
    tz: Boolean(c.zone) && Boolean(t.clientZone),
    cur: Boolean(c.currency),
    local: feeInTheirs(t) || (fee && (t.currency || 'GBP') !== 'GBP'),
    payer: Boolean(c.payer),
    org: Boolean(c.payer) && (t.funder !== 'org' || Boolean(t.organisationId)),
    fee,
    settle: Boolean(c.settle) && (k === 'sessions' || k === 'retainer'),
  };
}

/**
 * Where an agreement made from the engagement opens (DocuSign's send from a template, Stripe's saved price): at the
 * check when the records and the package answer everything, else at the one thing they can't (the fee, when the
 * engagement holds no price), which goes back to the check. Null: the questions from the first, as before (no
 * engagement, or a kind it isn't made into).
 */
export function openingQuestion(t, keys) {
  const c = t?.carried || {};
  if (!c.engagementId) return null;
  const k = kindOf(t);
  // A block of hours and a workshop (152) open at the check too, asking only the price when the engagement has none.
  if (k === 'hours' || k === 'oneoff') {
    const list = [...(k === 'oneoff' && !t.oneoff?.on ? ['on'] : []), 'rate', 'fee'].filter((x) => keys.includes(x));
    return list.length ? { q: list[0], fromCheck: true, ask: list } : { q: 'check', fromCheck: false, ask: [] };
  }
  if (k !== 'sessions' && k !== 'retainer') return null;
  // What the engagement doesn't hold is asked, and only that: how often and how long (a fixed period or ongoing
  // engagement doesn't say), the sessions a month for a retainer, and the fee when it has no price.
  const ask = [];
  if (k === 'sessions' && !c.often) ask.push('often');
  if (k === 'sessions' && !c.minutes) ask.push('len');
  if (k === 'retainer' && (c.perSession ? !c.minutes : !((c.often || c.perMonth) && c.minutes))) ask.push('rsess');
  ask.push('fee');
  const list = ask.filter((x) => keys.includes(x));
  return list.length ? { q: list[0], fromCheck: true, ask: list } : { q: 'check', fromCheck: false, ask: [] };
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

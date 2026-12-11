// Add engagement and Edit engagement, one form (follow-up 16, item 2; Tim, 7 Dec 2026: "it's just not functional?").
// Each kind says what it means and asks only its own questions:
//   A set number of sessions: how many, how often, how long, when it starts;
//   A fixed period: when it starts and ends;
//   Ongoing: how often, when it starts;
//   Per session (books when they like): how long, the price of a session, when it starts;
//   A monthly retainer (152): sessions a month, how long, where, when it starts (its fee is its monthly price);
//   A block of hours (152): the hours bought, the usual length, where, when it starts (its hourly rate);
//   A workshop (152): the day, how long, where (its price).
// Pro bono is who pays (152; NEXT.md 8 Dec 14:22 §4): nobody. Any kind can be pro bono, and an older engagement of the
// kind 'pro_bono' reads as ongoing coaching that nobody pays for.
// Nothing is filled in that doesn't apply: a new engagement saves nothing for a question its kind doesn't ask, and an
// edit keeps whatever the engagement already held for those (its data is never lost by changing how it's shown).
// Funding (item 3): the client funds it, or an organisation picked from a search (or made in place), with that
// organisation's own agreement when there is one; "Funded by" keeps the organisation's name for everything that reads it.
// Plain rules with no window: tests/performance/engagement-form.test.mjs.
import { CURRENCY, isCurrency, moneyText } from '../agreements/currency.js';
import { possessive } from '../possessive.js';
import { shownEngagementName } from './model.js';
import { leavingOf } from '../agreements/leftAgreement.js';
import { addMonthsToDay, invoicingOptions, invoicingProblem, isProBono, orgStartWay, priceUnit, restDueDefault, sessionsAMonthFor, unitOfRow } from './engagementInvoice.js';

/** What each kind is called in the form: words that say what it means (the stored kinds are unchanged). */
// 152 (cycle 23): a monthly retainer, a block of hours and a workshop join them; Pro bono left the kinds for Who pays?.
export const KIND_ASKS = Object.freeze([
  { value: 'sessions', label: 'A set number of sessions' },
  { value: 'fixed_period', label: 'A fixed period' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'retainer', label: 'A monthly retainer' },
  { value: 'pay_as_you_go', label: 'Per session: books when they like' },
  { value: 'hours', label: 'A block of hours' },
  { value: 'workshop', label: 'A workshop' },
]);
/** Who pays is nobody (152): the draft's funder 'none'. */
export const NOBODY = 'none';
export const nobodyPays = (d) => d?.funder === NOBODY;
/** Who pays as the invoicing rules read it: 'none' (pro bono), 'org' or 'self'. */
export const payerOfDraft = (d) => (nobodyPays(d) ? NOBODY : fundable(d?.kind) && d?.funder === 'org' ? 'org' : 'self');
/**
 * Package plus extras (152): the kinds whose client can buy extra sessions as they go: a set number of sessions, whose
 * sessions held beyond its count are the extras; and (cycle 25; NEXT.md 9 Dec 08:22 answer 2) a fixed period with a
 * number of sessions a month (each month in advance at a session's price), whose extras are the sessions beyond that
 * month's number. A fixed period with no number includes every session, so "They can buy extra sessions" isn't offered.
 */
export const EXTRAS_KINDS = Object.freeze(['sessions', 'fixed_period']);
/** A fixed period's sessions a month, when it has a number (each month in advance at a session's price), else null. */
export const periodMonthCount = (d) => (d?.kind === 'fixed_period' && d.invoicing === 'monthly_advance' && Number(d.sessionsAMonth ?? monthCountOf(d)) > 0 ? Number(d.sessionsAMonth ?? monthCountOf(d)) : null);
export const takesExtras = (d) => EXTRAS_KINDS.includes(d?.kind) && !nobodyPays(d) && (d.kind !== 'fixed_period' || periodMonthCount(d) != null);
/** A block of hours' hours, picked (152). */
export const HOUR_COUNTS = Object.freeze([...Array.from({ length: 20 }, (_, i) => i + 1), 25, 30, 40, 50, 60, 75, 100]);

/**
 * Whether the client page offers "Add session pack" (C6-9, cycle 6: a fixed period offered it): only an engagement
 * with a set number of sessions has sessions to add to; any other kind that already has a pack keeps the offer, so
 * an older engagement's packs can still be topped up.
 */
export function offersPack(engagement, packs = []) {
  if (!engagement) return false;
  if (engagement.kind === 'sessions') return true;
  return (packs || []).some((p) => p.engagement_id === engagement.id);
}

/** The questions each kind asks, in the form's order. */
// Item 61 (cycle 5, 118): every kind says how long its sessions are (with other lengths they may book too) and where
// they are (Zoom, by phone or in person), so the client books, and the agreement says, exactly what the engagement says.
const FIELDS = {
  sessions: ['sessions', 'every', 'minutes', 'place', 'starts'],
  fixed_period: ['minutes', 'place', 'starts', 'ends'],
  ongoing: ['every', 'minutes', 'place', 'starts'],
  pay_as_you_go: ['minutes', 'place', 'price', 'starts'],
  pro_bono: ['every', 'minutes', 'place', 'starts'],
  retainer: ['perMonth', 'minutes', 'place', 'starts'],
  hours: ['hours', 'minutes', 'place', 'starts'],
  workshop: ['minutes', 'place', 'starts'],
};
export const fieldsFor = (kind) => FIELDS[kind] || FIELDS.sessions;
/** B474 (cycle 35): the place question in the engagement's own words; a workshop is one day, not sessions. */
export const placeQuestion = (kind) => (kind === 'workshop' ? 'Where is the workshop?' : 'Where are the sessions?');
export const asks = (kind, field) => fieldsFor(kind).includes(field);
/**
 * What this draft asks (cycle 24): its kind's questions, less any its own answers make meaningless. A set number of
 * sessions that is one session has no rhythm, so "How often?" isn't asked (kept as none: the agreement reads "As we
 * agree", fromEngagement.js).
 */
/**
 * Sessions a month for each month in advance: the one picked, else what how often suggests, never more than a set
 * number of sessions holds (cycle 24: one session, with no rhythm asked, is one a month, not the rhythm's default 2).
 */
export function monthCountOf(d) {
  if (d?.sessionsAMonth != null) return d.sessionsAMonth;
  const n = sessionsAMonthFor(asksOf(d, 'every') ? d?.every : null);
  return d?.kind === 'sessions' && Number(d?.sessions) > 0 ? Math.min(n, Number(d.sessions)) : n;
}
// B562 (cycle 41): a new engagement has no kind until the coach picks one, and asks nothing else of its own till then.
export const asksOf = (d, field) => Boolean(d?.kind) && asks(d.kind, field) && !(field === 'every' && d?.kind === 'sessions' && Number(d?.sessions) === 1);
/** Whether the form asks the price of a session: Per session always, any other kind once it's invoiced (follow-up 17). */
export const asksPrice = (d) => asks(d.kind, 'price') || Boolean(d.invoicing);
/** Whether a kind can be funded by an organisation (pro bono is nobody's to fund). */
export const fundable = (kind) => kind !== 'pro_bono';
/** A retainer's sessions a month, picked (152). */
export const PER_MONTH = Object.freeze([1, 2, 3, 4, 6, 8]);

/** Usual length: five buttons, then Other (item 61: 120 minutes is one of Tim's own lengths). */
export const LENGTHS = Object.freeze([30, 45, 60, 90, 120]);
/** A fixed period's usual lengths in months (the agreement builder's own), each one tap (cycle 5, r1). */
export const RUN_MONTHS = Object.freeze([3, 6, 12]);
/** The day a fixed period ends that runs `n` months from `starts` (a day key): the same day `n` months on, or null. */
export const endAfterMonths = (starts, n) => (/^\d{4}-\d{2}-\d{2}/.test(String(starts || '')) && Number.isInteger(n) && n > 0 ? addMonthsToDay(starts, n) : null);
/** Where the sessions are (118's engagements.place_kind). */
export const PLACE_ASKS = Object.freeze([{ value: 'zoom', label: 'Zoom' }, { value: 'phone', label: 'By phone' }, { value: 'in_person', label: 'In person' }]);
/** B491 (cycle 36): the places a kind is offered; a workshop is a day with a group, on Zoom or in person, never a phone call. */
export const placeAsks = (kind) => (kind === 'workshop' ? PLACE_ASKS.filter((p) => p.value !== 'phone') : PLACE_ASKS);
/** The other lengths a client may also book: the usual ones and any saved, never the usual length itself. */
export function alsoLengths(minutes, saved = []) {
  const out = [...LENGTHS, ...saved.filter((m) => Number.isInteger(m) && m >= 15 && m <= 240 && m % 15 === 0)];
  return [...new Set(out)].filter((m) => m !== minutes).sort((a, b) => a - b);
}
/** Other lengths, picked, never typed: 15 minutes to 4 hours in steps of 15, and a length already saved. */
export function otherLengths(saved = null, max = 240) {
  const out = [];
  // A workshop (152) can run a whole day: up to 8 hours.
  for (let m = 15; m <= max; m += 15) if (!LENGTHS.includes(m)) out.push(m);
  if (Number.isInteger(saved) && saved >= 5 && saved <= 600 && !LENGTHS.includes(saved) && !out.includes(saved)) out.push(saved);
  return out.sort((a, b) => a - b);
}
/** "45 minutes", "1 hour", "1 hour 30 minutes". */
export function lengthWords(m) {
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hours = h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '';
  const mins = r ? `${r} minutes` : '';
  return [hours, mins].filter(Boolean).join(' ');
}

/** How often: Weekly, Fortnightly, Monthly, When they book (every_weeks 1, 2, 4 or none); an older saved rhythm stays a choice. */
export const BOOK = 'book';
export function howOften(savedEvery = null) {
  const out = [
    { value: '1', label: 'Weekly' }, { value: '2', label: 'Fortnightly' }, { value: '4', label: 'Monthly' }, { value: BOOK, label: 'When they book' },
  ];
  if (Number.isInteger(savedEvery) && ![1, 2, 4].includes(savedEvery)) out.splice(3, 0, { value: String(savedEvery), label: `Every ${savedEvery} weeks` });
  return out;
}

/** How many sessions: 1 to 50, picked. */
export const SESSION_COUNTS = Object.freeze(Array.from({ length: 50 }, (_, i) => i + 1));

/**
 * The form's draft from an engagement (or a new one): nothing that doesn't apply is filled in. A new engagement
 * starts today (`today`, the coach's day key), self-funded, with no count, rhythm, length or price chosen, and no kind:
 * "What kind of engagement?" waits for the coach's pick (B562, cycle 41; FU16), as Stripe's and HubSpot's new-record
 * forms leave a required type unchosen. An edit keeps the saved kind.
 */
export function draftOf(e, { id, today, currency = 'GBP' } = {}) {
  if (!e) {
    // B453 (cycle 34): `startsDefault` remembers the day the form chose (today), so a workshop, whose day is never today
    // by default, starts with it empty (keepPriceUnit) and another kind gets it back.
    return { id, kind: null, name: '', sessions: null, every: null, minutes: null, also: [], placeKind: 'zoom', place: '', whoCalls: 'coach', price: null, currency, starts: today || '', startsDefault: today || '', ends: '', funder: 'self', orgId: null, agreementId: null, invoicing: null,
      split: null, instalments: null, depositPercent: null, depositMinor: null, restDue: null, sessionsAMonth: null, pricePer: 'session', lengthPrices: {}, perMonth: null, hours: null, extras: false, extraPrice: null };
  }
  // 152: an older engagement of the kind 'pro_bono' reads as ongoing coaching that nobody pays for (the same questions).
  const proBono = isProBono(e);
  return {
    id: e.id, kind: e.kind === 'pro_bono' ? 'ongoing' : e.kind || 'sessions', leftAgreementId: e.left_agreement_id || null, name: shownEngagementName(e.name), // B293: the name as every screen shows it ("Per session", never the older "Pay as you go"), saved as shown
    perMonth: e.kind === 'retainer' && e.sessions_a_month != null ? Number(e.sessions_a_month) : null,
    hours: e.kind === 'hours' && Number(e.time_credit_minutes) > 0 ? Number(e.time_credit_minutes) / 60 : null,
    extras: Number(e.extra_price_minor) > 0, extraPrice: Number(e.extra_price_minor) > 0 ? Number(e.extra_price_minor) : null,
    sessions: e.sessions_total == null ? null : Number(e.sessions_total),
    every: e.every_weeks == null ? (asks(e.kind, 'every') ? BOOK : null) : String(e.every_weeks),
    minutes: e.default_minutes == null ? null : Number(e.default_minutes),
    also: Array.isArray(e.session_lengths) ? e.session_lengths.map(Number).filter((m) => m !== Number(e.default_minutes)) : [],
    placeKind: ['zoom', 'phone', 'in_person'].includes(e.place_kind) ? e.place_kind : 'zoom', place: e.place || '',
    whoCalls: e.who_calls === 'client' ? 'client' : 'coach',
    price: e.price_minor == null ? null : Number(e.price_minor), currency: e.currency || currency,
    starts: e.starts_on || '', ends: e.ends_on || '',
    funder: proBono ? NOBODY : e.organisation_id || e.funded_by ? 'org' : 'self', orgId: e.organisation_id || null, agreementId: e.funding_agreement_id || null,
    fundedText: e.organisation_id ? null : e.funded_by || null,
    // B124: a client who books when they like is invoiced per session unless the coach picked another way.
    invoicing: e.invoicing || (!proBono && STARTS_ON[e.kind]) || null,
    ...(!e.invoicing && STARTS_ON[e.kind] && !proBono ? { invoicingDefault: true } : {}),
    // Cycle 25: the way it was saved with, kept even where the kind no longer offers it (a retainer's "Monthly").
    keptInvoicing: e.invoicing || null,
    // 114: a split's organisation share, and what each way of invoicing asks.
    split: e.split_percent == null ? null : Number(e.split_percent),
    instalments: e.instalments == null ? null : Number(e.instalments),
    depositPercent: e.deposit_percent == null ? null : Number(e.deposit_percent),
    // 131: a deposit picked as an amount ("Other"), and what the price is the price of.
    depositMinor: e.deposit_minor == null ? null : Number(e.deposit_minor),
    pricePer: unitOfRow(e),
    restDue: e.rest_due_on || null,
    sessionsAMonth: e.sessions_a_month == null ? null : Number(e.sessions_a_month),
    // 149: a price set for another length (minutes to minor units); a length without one is pro rata.
    lengthPrices: e.length_prices && typeof e.length_prices === 'object' ? { ...e.length_prices } : {},
  };
}

/**
 * The other lengths' prices (NEXT.md 8 Dec 19:24 §4 h4), for a price of a session: each length the client can book
 * besides the usual one, at the price set for it or pro rata ("90 minutes · £262.50, pro rata"). [] when the price
 * isn't a session's, or isn't typed yet. { minutes, minor, set }.
 */
export function lengthPriceRows(d) {
  const unit = d?.invoicing ? priceUnit(d.kind, d.invoicing, d.pricePer) : 'session';
  const price = Number(d?.price);
  const usual = Number(d?.minutes) || 60;
  if (unit !== 'session' || !Number.isInteger(price) || price <= 0) return [];
  return [...new Set((d.also || []).map(Number))].filter((m) => m > 0 && m !== usual).sort((a, b) => a - b).map((m) => {
    const set = Number(d.lengthPrices?.[String(m)]);
    return Number.isInteger(set) && set > 0 ? { minutes: m, minor: set, set: true } : { minutes: m, minor: Math.round((price * m) / usual), set: false };
  });
}

/**
 * The price repeated with its currency in words, under How are they invoiced? (M30, NEXT.md 8 Dec 19:24 §4 h4: a coach
 * can't miss the currency): "US$175 a session, in US dollars." Null with no price typed.
 */
export function priceSummary(d) {
  const c = d?.currency || 'GBP';
  const price = Number(d?.price);
  if (!Number.isInteger(price) || price <= 0 || !CURRENCY[c]) return null;
  const unit = d.invoicing ? priceUnit(d.kind, d.invoicing, d.pricePer) : 'session';
  const per = { session: 'a session', package: d.kind === 'workshop' ? 'for the workshop' : 'for the package', month: 'a month', hour: 'an hour' }[unit] || 'a session';
  // A block of hours (cycle 25; 08:22): the sum, "20 hours × US$200 = US$4,000", from whichever price was given.
  if (d.kind === 'hours') {
    const sum = blockSum(d);
    return sum ? `${sum.hours === 1 ? '1 hour' : `${sum.hours} hours`} × ${moneyText(sum.rateMinor, c)} = ${moneyText(sum.blockMinor, c)}, in ${CURRENCY[c].name}.` : null;
  }
  return `${moneyText(price, c)} ${per}, in ${CURRENCY[c].name}.`;
}

/** 149's length_prices from the form: only a length still offered, with a price typed for it; null when none. */
export function lengthPricesOf(d) {
  const out = {};
  for (const r of lengthPriceRows(d)) if (r.set) out[String(r.minutes)] = r.minor;
  return Object.keys(out).length ? out : null;
}

/** The first thing missing or wrong, as { at, line }, or null. Pressed too early, the form says what's missing. */
export function draftProblem(d, { orgName = '' } = {}) {
  const need = (f) => asksOf(d, f);
  if (!d?.kind) return { at: 'kind', line: 'Choose what kind of engagement to carry on.' };
  if (need('sessions') && !(Number.isInteger(d.sessions) && d.sessions >= 1 && d.sessions <= 1000)) return { at: 'sessions', line: 'Choose how many sessions to carry on.' };
  if (need('perMonth') && !(Number.isInteger(d.perMonth) && d.perMonth >= 1 && d.perMonth <= 12)) return { at: 'perMonth', line: 'Choose how many sessions a month to carry on.' };
  if (need('hours') && !(Number(d.hours) > 0 && Number(d.hours) <= 10000)) return { at: 'hours', line: 'Choose how many hours to carry on.' };
  if (need('every') && !d.every) return { at: 'every', line: 'Choose how often to carry on.' };
  if (need('minutes') && !(Number.isInteger(d.minutes) && d.minutes >= 5 && d.minutes <= 600)) return { at: 'minutes', line: 'Choose the usual length to carry on.' };
  if (need('place') && d.placeKind === 'in_person' && !String(d.place || '').trim()) return { at: 'place', line: d.kind === 'workshop' ? 'Type where the workshop is to carry on.' : 'Type where the sessions are to carry on.' };
  if (need('price') && d.price != null && !(Number.isInteger(d.price) && d.price >= 0 && d.price <= 100000000)) return { at: 'price', line: 'Type the price of a session.' };
  if (need('price') && !isCurrency(d.currency)) return { at: 'price', line: 'Choose a currency to carry on.' };
  if (need('starts') && !d.starts) return { at: 'starts', line: d.kind === 'workshop' ? 'Choose the day of the workshop to carry on.' : 'Choose the day it starts to carry on.' };
  if (need('ends') && !d.ends) return { at: 'ends', line: 'Choose the day it ends to carry on.' };
  if (need('ends') && d.starts && d.ends && d.ends < d.starts) return { at: 'ends', line: 'The end comes after the start.' };
  if (fundable(d.kind) && d.funder === 'org' && !d.orgId && !String(orgName || '').trim() && !d.fundedText) return { at: 'org', line: 'Choose the organisation to carry on.' };
  // How they're invoiced (follow-up 17, item 3): optional, but once chosen it needs the price of a session (and a
  // package up front its count), so every invoice is drafted from here with nothing typed twice.
  const funded = fundable(d.kind) && d.funder === 'org';
  const inv = invoicingProblem({ invoicing: d.invoicing, kind: d.kind, sessions: d.sessions, price: d.price, funder: payerOfDraft(d), split: funded ? d.split ?? null : null,
    instalments: d.instalments, depositPercent: d.depositPercent, depositMinor: d.depositMinor ?? null, sessionsAMonth: monthCountOf(d), hours: d.hours, keep: d.keptInvoicing, pricePer: d.pricePer });
  if (inv) return inv;
  // Package plus extras (152): switched on, it needs the price of an extra session.
  if (takesExtras(d) && d.extras && !(Number.isInteger(d.extraPrice) && d.extraPrice > 0 && d.extraPrice <= 100000000)) return { at: 'extra-price', line: 'Type the price of an extra session to carry on.' };
  if (d.invoicing && !isCurrency(d.currency)) return { at: 'price', line: 'Choose a currency to carry on.' };
  return null;
}

/** The kind a client books when they like (B124): invoiced per session from the start. */
export const PER_SESSION_KIND = 'pay_as_you_go';
/**
 * The way a kind starts ticked on (picked, and changeable where it has others): Per session for a client who books when
 * they like (B124); each month in advance for a monthly retainer, its one way (cycle 25; NEXT.md 9 Dec 08:22).
 */
export const STARTS_ON = Object.freeze({ [PER_SESSION_KIND]: 'per_session', retainer: 'monthly_advance' });
/**
 * B124 (NEXT.md 8 Dec 11:22): "How are they invoiced?" can never be left empty. Save on the engagement form asks for it
 * in one line beside the question (draftProblem's shape, at 'invoicing'); pro bono has nothing to choose.
 */
export function invoicingMissing(d) {
  // B562: with no kind yet, the kind is what's missing (draftProblem says so under it).
  if (!d || !d.kind || d.invoicing) return null;
  const funded = fundable(d.kind) && d.funder === 'org';
  if (!invoicingOptions(d.kind, payerOfDraft(d), { split: funded && Boolean(d.split), keep: d.keptInvoicing }).length) return null;
  return { at: 'invoicing', line: 'Choose how they’re invoiced to carry on.' };
}

// The kind's own fields, where a problem keeps the set-up's kind step from moving on (draftProblem's `at`).
const KIND_FIELDS = ['kind', 'sessions', 'perMonth', 'hours', 'every', 'minutes', 'starts', 'ends'];
/**
 * Whether a step of Add client's set-up would block its Next (B64, cycle 5; stepFrame.js stepSkip's `blocked`): its own
 * check still has something to say, so "Skip for now" shows beside Next (and does the step's own skip). Who pays
 * ('pays'): an organisation chosen but not named. The kind ('kind'): one of its own fields missing or wrong. How they're
 * invoiced ('invoicing'): a way chosen that still needs its price, unless there's no engagement. Where they are
 * ('where') never blocks: an empty zone is kept as none. `newOrg`: the organisation being made in place ({ name }).
 */
export function setupBlocked(key, { eng, newOrg = null, noEngagement = false } = {}) {
  if (!eng) return false;
  const orgName = String(newOrg?.name || '').trim();
  // An associate's "Ask Tim to add …" (cycle 6, C5-4) names the organisation too: the set-up finishes with it waiting.
  if (key === 'pays') return eng.funder === 'org' && !eng.orgId && !orgName && !String(eng.fundedText || '').trim();
  if (key !== 'kind' && key !== 'invoicing') return false;
  if (key === 'invoicing' && noEngagement) return false;
  const wrong = draftProblem(eng, { orgName });
  if (!wrong) return false;
  const kindsOwn = KIND_FIELDS.includes(wrong.at) || (wrong.at === 'price' && asks(eng.kind, 'price'));
  return key === 'kind' ? kindsOwn : !kindsOwn && wrong.at !== 'org';
}

/**
 * The engagement row to save. A question this kind asks takes the form's answer; one it doesn't ask keeps what the
 * engagement held before (an edit), or nothing (a new one; the usual length then stays the database's 60). `org` is
 * the funding organisation ({ id, name }) or null.
 */
export function engagementRow(d, before, { coachId, profileId = null, groupId = null, org = null, today = null } = {}) {
  const keep = (field, column, fromForm) => (asks(d.kind, field) ? fromForm : (before ? before[column] ?? null : null));
  const minutes = keep('minutes', 'default_minutes', d.minutes);
  const funded = fundable(d.kind) && d.funder === 'org';
  const split = funded && Number.isInteger(d.split) && d.split >= 1 && d.split <= 99 ? d.split : null;
  const nobody = nobodyPays(d);
  const invoiced = !nobody && Boolean(d.invoicing) && invoicingOptions(d.kind, funded ? 'org' : 'self', { split: Boolean(split), keep: d.keptInvoicing }).some((o) => o.value === d.invoicing);
  const way = invoiced ? d.invoicing : null;
  const row = {
    ...(before || {}),
    id: d.id, coach_id: coachId, profile_id: profileId, group_id: groupId, kind: d.kind,
    name: String(d.name || '').trim().slice(0, 120) || null,
    sessions_total: keep('sessions', 'sessions_total', d.sessions),
    sessions_held: before?.sessions_held || 0,
    default_minutes: minutes == null ? (before?.default_minutes ?? 60) : minutes,
    // 118: the lengths the client may book, the usual first (null: the usual length alone), and where the sessions are.
    session_lengths: asks(d.kind, 'minutes') ? (minutes != null && (d.also || []).length ? [minutes, ...[...new Set(d.also)].filter((m) => m !== minutes)].slice(0, 6) : null) : (before ? before.session_lengths ?? null : null),
    place_kind: asks(d.kind, 'place') ? (d.placeKind || 'zoom') : (before ? before.place_kind ?? null : null),
    place: asks(d.kind, 'place') ? (d.placeKind && d.placeKind !== 'zoom' && !(d.placeKind === 'phone' && d.whoCalls === 'client') ? String(d.place || '').trim().slice(0, 200) || null : null) : (before ? before.place ?? null : null),
    // 130: who calls on a phone engagement; null is the coach (You call them), so a row from before 130 never waits for it.
    who_calls: asks(d.kind, 'place') ? (d.placeKind === 'phone' && d.whoCalls === 'client' ? 'client' : null) : (before ? before.who_calls ?? null : null),
    every_weeks: keep('every', 'every_weeks', asksOf(d, 'every') && d.every && d.every !== BOOK ? Number(d.every) : null),
    starts_on: keep('starts', 'starts_on', d.starts || null),
    ends_on: keep('ends', 'ends_on', d.ends || null),
    // A block of hours (152): the hours bought, kept as the time credit the sessions and logged time draw down.
    time_credit_minutes: asks(d.kind, 'hours') ? (Number(d.hours) > 0 ? Math.round(Number(d.hours) * 60) : null) : (before ? before.time_credit_minutes ?? null : null),
    // Who pays is nobody (152): pro bono, any kind; an older 'pro_bono' row edited takes the kind it's shown as.
    pro_bono: nobody,
    // Package plus extras (152): the price of each extra session, in the engagement's currency.
    extra_price_minor: !nobody && takesExtras(d) && d.extras && Number(d.extraPrice) > 0 ? d.extraPrice : null,
    // The price of a session is asked by Per session, and by any kind once it is invoiced (follow-up 17, item 3).
    price_minor: nobody ? null : invoiced ? (d.price ?? null) : keep('price', 'price_minor', d.price ?? null),
    currency: nobody ? null : asks(d.kind, 'price') || invoiced || (takesExtras(d) && d.extras && d.extraPrice) ? (d.price != null || (d.extras && d.extraPrice) ? d.currency : null) : (before ? before.currency ?? null : null),
    invoicing: invoiced ? d.invoicing : null,
    // Cycle 4, B12 (105): switching invoicing on starts it today ("Invoiced from"), so the sessions already held are
    // never drafted by themselves (the one-time offer lists them); an engagement already invoiced keeps its day.
    // Switched off, the day goes with it.
    invoiced_from: invoiced ? ((before?.invoicing && before?.invoiced_from) || today || null) : null,
    organisation_id: funded && org ? org.id : null,
    // B155: linked to the organisation's agreement that covers them, unless the coach chose to invoice anyway (the
    // form said "… agreement already covers …" first), when the way they picked is kept and drafts as it says.
    funding_agreement_id: funded && org && d.agreementId && !(d.covering && d.covering.id === d.agreementId && invoiced) ? d.agreementId : null,
    funded_by: funded ? (org ? String(org.name).slice(0, 120) : (d.fundedText || null)) : null,
    // 114: funded by the organisation and the client together, and what the way of invoicing chosen asks (only its own).
    split_percent: split && org ? split : null,
    instalments: way === 'instalments' ? d.instalments : null,
    // 131: a deposit is a share or, with Other, an amount; never both.
    deposit_percent: way === 'deposit' && !(Number(d.depositMinor) > 0) ? d.depositPercent : null,
    deposit_minor: way === 'deposit' && Number(d.depositMinor) > 0 ? d.depositMinor : null,
    // 131: what the price is the price of (a session's stays null, as every engagement before 131 reads).
    // A block of hours (cycle 25) keeps the price it was given: its hourly rate, or the price for the block ('package').
    price_per: invoiced && d.kind === 'hours' ? (d.pricePer === 'package' ? 'package' : 'hour') : invoiced && priceUnit(d.kind, way, d.pricePer) !== 'session' ? priceUnit(d.kind, way, d.pricePer) : null,
    rest_due_on: way === 'deposit' ? (d.restDue || restDueDefault(d.starts, today)) : null,
    // A retainer's sessions a month (152) are its own; each month in advance at a session's price says how many.
    sessions_a_month: d.kind === 'retainer' ? (Number.isInteger(d.perMonth) ? d.perMonth : null)
      : way === 'monthly_advance' && priceUnit(d.kind, way) === 'session' ? monthCountOf(d) : null,
    status: before?.status || 'active',
  };
  // C27-ELENA (176): invoiced by the engagement while the organisation's signed agreement still names them, the client
  // leaves that agreement today (a record of its own; the signed agreement is never rewritten). Linked to it again, they're
  // back. Sent only when there is something to say, so a database before 176 is never asked for the columns.
  // B492 (cycle 37; 200): an engagement updated from a signed package says so until the coach changes what was signed
  // (the kind, the count, the price, its currency or how it's invoiced); then it's the coach's own again, drafting as it says.
  if (before?.follows_version_id && ['kind', 'sessions_total', 'price_minor', 'price_per', 'currency', 'invoicing', 'instalments'].some((k) => (row[k] ?? null) !== (before[k] ?? null))) {
    row.follows_version_id = null;
    row.follows_signed_at = null;
  }
  const leaving = leavingOf({ before, covering: funded && org ? d.covering : null, invoiced, linkedTo: row.funding_agreement_id, today });
  if (leaving) Object.assign(row, leaving);
  // 149: a price set for another length. Sent only when one is set, or to clear one set before (held until 149 is there).
  const lengths = lengthPricesOf(d);
  if (lengths || before?.length_prices) row.length_prices = lengths;
  else delete row.length_prices;
  // A period's end before its start can't be saved (049's check); an end kept from before a kind change is dropped then.
  if (row.ends_on && row.starts_on && row.ends_on < row.starts_on) row.ends_on = null;
  return row;
}

/**
 * A change to the form that moves what the price is the price of (a kind or a way of invoicing; 131) leaves the price
 * empty, so a session's price is never kept as a month's or a package's: the patch, with `price: null` when the unit moves.
 */
export function keepPriceUnit(d, patch) {
  // B453 (cycle 34; follow-up 16: nothing pre-filled that doesn't apply): a workshop's day is picked, never today by
  // default (Google Calendar and Calendly ask the event's day). The form's own start (today, never picked) is let go when
  // the kind becomes a workshop, so Save says "Choose the day of the workshop to carry on." under the picker, and comes
  // back when another kind is chosen again. A day the coach picked, or one saved before, is always kept.
  // B491 (cycle 36): a workshop is never by phone; a phone place picked for another kind goes back to Zoom with it.
  if (patch.kind === 'workshop' && !('placeKind' in patch) && d.placeKind === 'phone') patch = { ...patch, placeKind: 'zoom', place: '', whoCalls: 'coach' };
  if (patch.kind && !('starts' in patch) && !d.startsPicked && d.startsDefault) {
    if (patch.kind === 'workshop' && d.kind !== 'workshop' && d.starts === d.startsDefault) patch = { ...patch, starts: '' };
    else if (patch.kind !== 'workshop' && d.kind === 'workshop' && !d.starts) patch = { ...patch, starts: d.startsDefault };
  }
  // B124 (NEXT.md 8 Dec 11:22): "Per session: books when they like" starts on Per session (picked, and can be changed),
  // so "How are they invoiced?" is never left empty for it. `invoicingDefault` says the form chose it, not the coach.
  // Cycle 25 (08:22): a monthly retainer starts ticked on "Each month in advance", its one way, as a Stripe subscription.
  if (STARTS_ON[patch.kind] && !nobodyPays({ ...d, ...patch }) && !('invoicing' in patch) && !invoicingOptions(patch.kind, d.funder === 'org' ? 'org' : 'self', { split: Boolean(d.split) }).some((o) => o.value === d.invoicing)) {
    patch = { ...patch, invoicing: STARTS_ON[patch.kind], invoicingDefault: true };
  } else if (patch.kind && !STARTS_ON[patch.kind] && d.invoicingDefault && !('invoicing' in patch)) {
    // The form's own Per session start goes with the kind that made it: another kind starts unchosen, as before B124.
    patch = { ...patch, invoicing: null, invoicingDefault: false };
  }
  // 152: a kind that can't be invoiced the way chosen (a workshop monthly) starts its way unchosen; who pays nobody
  // (pro bono) has no way, price or share.
  if (patch.kind && d.invoicing && !('invoicing' in patch) && !invoicingOptions(patch.kind, payerOfDraft({ ...d, ...patch }), { split: Boolean(d.split), keep: d.keptInvoicing }).some((o) => o.value === d.invoicing)) {
    // The organisation's own start (B29) moves with the kind: billed to it, or the kind's first way (a workshop, up front).
    const restart = d.invoicingFromOrg && payerOfDraft({ ...d, ...patch }) === 'org' ? orgStartWay(patch.kind) : null;
    patch = { ...patch, invoicing: restart, invoicingDefault: false, invoicingFromOrg: Boolean(restart) };
  }
  if (patch.funder === NOBODY) patch = { ...patch, invoicing: null, invoicingDefault: false, split: null, price: null, extras: false, extraPrice: null };
  else if (patch.funder && nobodyPays(d) && STARTS_ON[d.kind] && !('invoicing' in patch)) patch = { ...patch, invoicing: STARTS_ON[d.kind], invoicingDefault: true };
  const next = { ...d, ...patch };
  const was = d.invoicing ? priceUnit(d.kind, d.invoicing, d.pricePer) : 'session';
  const now = next.invoicing ? priceUnit(next.kind, next.invoicing, next.pricePer) : 'session';
  return was !== now && d.price != null && !('price' in patch) ? { ...patch, price: null } : patch;
}

/** B215 (cycle 24): the organisation on record with exactly the name typed before organisations were records, or null. */
export function sameNameOrg(organisations, typed) {
  const want = String(typed || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!want) return null;
  const hits = (organisations || []).filter((o) => String(o.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === want);
  return hits.length === 1 ? hits[0] : null;
}

/** The organisations that match what's typed, best first (a name starting with it, then containing it). */
export function findOrganisations(organisations, query, limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  const list = (organisations || []).filter((o) => o && o.name);
  if (!q) return [...list].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
  return list.filter((o) => o.name.toLowerCase().includes(q))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** An organisation's own agreements an engagement can sit under: its sponsor agreements, the newest first, ended ones last. */
export function fundingAgreements(agreements, orgId) {
  if (!orgId) return [];
  const rank = (a) => (a.status === 'signed' ? 0 : a.status === 'sent' ? 1 : a.status === 'draft' ? 2 : 3);
  return (agreements || []).filter((a) => a.kind === 'sponsor' && a.organisation_id === orgId)
    .sort((a, b) => rank(a) - rank(b) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}
/**
 * B155 (NEXT.md 8 Dec 15:22 §3.2): the organisation's running agreement that already covers this client, or null: a
 * signed agreement of that organisation whose people include them (a team agreement's terms.team.people, as the
 * organisation page's "Under CLARITY-AG-0022" reads them), or a signed sponsor agreement made for them. Newest first.
 */
export function coveringAgreement({ profileId, orgId, agreements = [], versions = [] }) {
  if (!profileId || !orgId) return null;
  const signed = (agreements || []).filter((a) => a && a.organisation_id === orgId && a.status === 'signed')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  for (const a of signed) {
    if (a.kind === 'sponsor' && a.profile_id === profileId) return a;
    const v = (versions || []).filter((x) => x && x.agreement_id === a.id && (x.status === 'signed' || x.version === a.current_version))
      .sort((x, y) => (Number(y.version) || 0) - (Number(x.version) || 0))[0];
    if ((v?.terms?.team?.people || []).some((p) => p?.profileId === profileId)) return a;
  }
  return null;
}
/** "Covered by CLARITY-AG-0022." */
export const coveredByLine = (a) => `Covered by ${a?.reference || 'its agreement'}.`;
/** "Harbour Rowing’s agreement already covers Elena’s sessions." */
export const alreadyCoveredLine = (orgName, first) => `${possessive(orgName || 'The organisation')} agreement already covers ${first ? possessive(first) : 'their'} sessions.`;

const STATUS_WORDS = { draft: 'Draft', sent: 'Sent, waiting to be signed', signed: 'Signed', ended: 'Ended', ended_not_renewed: 'Ended' };
/** "CLARITY-AG-0012 · Signed". */
export const agreementChoiceWords = (a) => `${a.reference || 'Agreement'} · ${STATUS_WORDS[a.status] || 'Draft'}`;

/**
 * B179 (sweep slice 3): the lengths a session's "How long was it?" or "How long is it?" offers as one tap each, with
 * Other (any 15-minute length, otherLengths) after them, so a session that ran 45 or 75 minutes can be recorded and
 * one offered length is never a one-part switch. A session that has started offers the usual lengths as well as the
 * engagement's (Fathom records the real length; Google Calendar edits the end freely); one not yet started offers the
 * engagement's own. `other`: the saved length isn't one of the taps, so Other is chosen with its picker open.
 */
export function sessionLengthChoices(lengths = [], minutes = null, { started = false, wide = true } = {}) {
  const ok = (n) => Number.isInteger(n) && n >= 5 && n <= 600;
  // Before 118 a session can only be 30, 60 or 90 minutes (050's check): those three, and no Other.
  const usual = wide ? LENGTHS : [30, 60, 90];
  const taps = [...new Set([...(started || !wide ? usual : []), ...lengths].map(Number).filter((n) => ok(n) && (wide || usual.includes(n))))].sort((a, b) => a - b);
  const m = Number(minutes);
  return { taps, other: wide && ok(m) && !taps.includes(m), canOther: wide };
}

/** The usual session lengths the one Length menu offers after the engagement's own (NEXT.md 9 Dec 08:22 answer 4). */
export const MENU_LENGTHS = Object.freeze([30, 45, 60, 75, 90, 120]);
/** "Other…", the menu's last answer, which opens the 15-minute picker. */
export const OTHER_LENGTH = 'other';
/**
 * B179 (cycle 25; NEXT.md 9 Dec 08:22 answer 4, Google Calendar's and Calendly's duration menu): a session's length is
 * one "Length" drop-down at every size, never typed: the engagement's own lengths first (the usual one first), then the
 * usual 30, 45, 60, 75, 90 and 120 minutes, then "Other…", which opens a picker in 15-minute steps (otherLengths). A
 * length saved that is none of these (a Fathom 50 minutes) is listed after the engagement's. Before 118 only 30, 60 and
 * 90 can be saved (050's check), with no Other. { options: [{ value, label }], other }: `other` is true while the saved
 * length is one only the picker holds (never: every saved length is in the menu).
 */
export function lengthMenu(lengths = [], minutes = null, { wide = true } = {}) {
  const ok = (n) => Number.isInteger(n) && n >= 5 && n <= 600;
  const allowed = (n) => ok(n) && (wide || [30, 60, 90].includes(n));
  const own = [...new Set((lengths || []).map(Number).filter(allowed))];
  const m = Number(minutes);
  const saved = allowed(m) && !own.includes(m) && !MENU_LENGTHS.includes(m) ? [m] : [];
  const usual = (wide ? MENU_LENGTHS : [30, 60, 90]).filter((n) => !own.includes(n) && !saved.includes(n));
  const options = [...own, ...saved, ...usual].map((n) => ({ value: String(n), label: lengthWords(n) }));
  return { options: wide ? [...options, { value: OTHER_LENGTH, label: 'Other…' }] : options };
}

/**
 * A block of hours' price (cycle 25; NEXT.md 9 Dec 08:22 answer 2): asked as "Hourly rate" or "Price for the block", a
 * two-way pick, whichever is filled working out the other, so nothing is asked twice. The draft keeps the one typed
 * (`price`) and which it is (`pricePer`: 'package' for the block, else the hourly rate). { hours, rateMinor, blockMinor,
 * by } or null until the hours and a price are there.
 */
export const BLOCK_PRICE_ASKS = Object.freeze([{ value: 'hour', label: 'Hourly rate' }, { value: 'package', label: 'Price for the block' }]);
export function blockSum(d) {
  const hours = Number(d?.hours);
  const price = Number(d?.price);
  if (!(hours > 0) || !Number.isInteger(price) || price <= 0) return null;
  if (d.pricePer === 'package') return { hours, rateMinor: Math.round(price / hours), blockMinor: price, by: 'package' };
  return { hours, rateMinor: price, blockMinor: Math.round(price * hours), by: 'hour' };
}
/** Switching the pick carries the price across (20 hours at US$200 becomes US$4,000 for the block), never empties it. */
export function blockPricePick(d, by) {
  if ((d?.pricePer === 'package' ? 'package' : 'hour') === by) return {};
  const sum = blockSum(d);
  return { pricePer: by, price: sum ? (by === 'package' ? sum.blockMinor : sum.rateMinor) : d?.price ?? null };
}

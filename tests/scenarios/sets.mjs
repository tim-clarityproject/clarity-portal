// The scenario sets (Tim, 7 Dec, 15:11; working rule 11): one per job, each its own dimensions, taken word for word
// from ~/Downloads/clarity-phase-6a/scenario-testing.md (sections 1 and 3). Each set is
//   fast: the pairwise core, the smallest seeded selection this build finds in which every value appears and every valid
//         pair of values appears together at least once (run before every preview commit);
//   full: the core plus seeded random mixes, to the set's size (run at the start of each session while a branch waits,
//         and always before any merge to main).
// `invalid` lists the pairs that can't be true of one client or booking, each with its reason; the coverage checker
// proves every other pair is there (tests/scenarios/coverage.test.mjs).

import { coveringRows, coverage, randomRows, rngFrom } from './lib/pairwise.mjs';
import { PLACES, ORGS, SPONSORS, personFor, emailFor, mobileFor } from './lib/people.mjs';

const has = (row, d, v) => row[d] !== undefined && (Array.isArray(v) ? v.includes(row[d]) : row[d] === v);
/** A rule: true when the two named values are chosen together (either order). */
const pairRule = (d1, v1, d2, v2) => (row) => has(row, d1, v1) && has(row, d2, v2);
/** "Only with": d1=v1 only with d2 in [ok]. */
const onlyWith = (d1, v1, d2, ok) => (row) => has(row, d1, v1) && row[d2] !== undefined && !ok.includes(row[d2]);

// ---------------------------------------------------------------- 1. Add client: 1,000 client profiles
const ADD_CLIENT = {
  job: 'addClient',
  title: 'Add client (the whole client: add, engagement, agreement and invoicing, a session booked, moved and cancelled, an invoice, a to-do)',
  size: 1000,
  seed: 1107,
  dims: {
    payer: ['themselves', 'organisation', 'split', 'pro_bono', 'sponsor'],
    orgShape: ['one_client', 'two_to_five', 'whole_team', 'several_coaches', 'org_agreement_later'],
    engagement: ['set_sessions', 'per_session', 'retainer', 'fixed_period', 'ongoing', 'time_credit', 'one_off', 'team_workshop', 'mix'],
    invoicing: ['upfront_full', 'instalments', 'monthly_advance', 'monthly_arrears', 'per_session_after', 'org_billed', 'split_invoices', 'deposit_then_rest', 'not_invoiced'],
    length: ['30', '45', '60', '90', '120', 'varying'],
    frequency: ['weekly', 'fortnightly', 'monthly', 'irregular'],
    mode: ['in_person', 'zoom', 'phone'],
    place: Object.keys(PLACES),
    dates: ['ordinary', 'across_clock_change'],
    currency: ['GBP', 'USD', 'EUR', 'CAD', 'AUD', 'AED'],
    lifecycle: ['new', 'mid_month_start', 'paused', 'extended', 'ending_early', 'renewed', 'changing_kind', 'returning', 'moved_coach'],
    contact: ['email_mobile', 'email_only', 'assistant_email', 'long_name', 'accents', 'one_name', 'apostrophe'],
  },
  rules: [
    // Pro bono is never invoiced, and only pro bono isn't (a value added to the brief's eight so pro bono has a truthful answer).
    ['pro bono is not invoiced', onlyWith('payer', 'pro_bono', 'invoicing', ['not_invoiced'])],
    ['only pro bono is not invoiced', onlyWith('invoicing', 'not_invoiced', 'payer', ['pro_bono'])],
    // Billed to the organisation needs an organisation or a sponsor paying.
    ['billed to the organisation needs one paying', onlyWith('invoicing', 'org_billed', 'payer', ['organisation', 'sponsor'])],
    // Split invoices are how a split is billed, and a split is billed by split invoices.
    ['split invoices only for a split', onlyWith('invoicing', 'split_invoices', 'payer', ['split'])],
    ['a split is billed in split invoices', onlyWith('payer', 'split', 'invoicing', ['split_invoices'])],
    // C25-SCEN-IMPOSSIBLE (cycle 26; NEXT.md 9 Dec 08:22): a workshop is one event, billed up front, in instalments,
    // split, or a deposit then the rest (row 63), never per session held or month by month; a block of hours is paid
    // for in advance (Harvest), never month by month and never per session (that's the per-session kind's job, C6-EP3).
    ['a workshop is never invoiced per session', pairRule('engagement', 'team_workshop', 'invoicing', 'per_session_after')],
    ['a workshop is never invoiced monthly', pairRule('engagement', 'team_workshop', 'invoicing', ['monthly_advance', 'monthly_arrears'])],
    ['a block of hours is never invoiced monthly', pairRule('engagement', 'time_credit', 'invoicing', ['monthly_advance', 'monthly_arrears'])],
    ['a block of hours is never invoiced per session', pairRule('engagement', 'time_credit', 'invoicing', 'per_session_after')],
  ],
};

// ---------------------------------------------------------------- 3. Booking
const BOOKING = {
  job: 'booking',
  title: 'Booking: book, move and cancel a session',
  size: 240,
  seed: 2207,
  dims: {
    who: ['coach', 'client_link', 'assistant_link'],
    // Every zone is in the time zones set; here each kind of clock (UK, US with and without daylight saving, no change
    // east of the UK, the southern hemisphere, a traveller), each played by a place from section 1.
    where: ['uk', 'us_dst', 'us_no_dst', 'gulf_india', 'southern', 'traveller'],
    kind: ['coaching', 'discovery', 'three_way', 'review', 'group'],
    length: ['30', '45', '60', '90', '120'],
    mode: ['zoom', 'in_person', 'phone'],
    notice: ['under_24h', 'next_day', 'next_week', 'next_month'],
    clash: ['none', 'own_session', 'google_busy'],
    holiday: ['none', 'client_holiday', 'coach_away'],
    clocks: ['none', 'crosses_uk_change', 'crosses_client_change'],
    move: ['with_notice', 'inside_notice'],
    // B483 (cycle 35; NEXT.md 10 Dec 12:22 points p and t; B443): the cancel, told or not told ("Tell [client]" ticked or
    // not, as Google Calendar's Send or Don't send), and then Undo in the toast or not. Undo puts the call back exactly
    // and tells nobody (194), as Google Calendar's Undo does.
    tell: ['told', 'not_told'],
    undo: ['none', 'undo'],
  },
  rules: [
    // A discovery call is with someone who isn't a client yet; a group session has a group, not one client's link.
    ['a group session is booked by the coach', onlyWith('kind', 'group', 'who', ['coach'])],
    ['a three-way is booked by the coach', onlyWith('kind', 'three_way', 'who', ['coach'])],
  ],
};

// ---------------------------------------------------------------- 3. Invoicing
const INVOICING = {
  job: 'invoicing',
  title: 'Invoicing: every billing pattern, part payments, refunds, voids, currencies',
  size: 240,
  seed: 3307,
  dims: {
    pattern: ['upfront_full', 'instalments', 'monthly_advance', 'monthly_arrears', 'per_session_after', 'org_billed', 'split_invoices', 'deposit_then_rest', 'one_off'],
    payer: ['themselves', 'organisation', 'sponsor', 'split'],
    currency: ['GBP', 'USD', 'EUR', 'CAD', 'AUD', 'AED'],
    paid: ['unpaid', 'part_paid', 'paid_in_full'],
    correction: ['none', 'refund_full', 'refund_part', 'void', 'credit_note'],
    due: ['on_receipt', 'in_14', 'in_30'],
    lines: ['one', 'several'],
  },
  rules: [
    ['billed to the organisation needs one paying', onlyWith('pattern', 'org_billed', 'payer', ['organisation', 'sponsor'])],
    ['split invoices only for a split', onlyWith('pattern', 'split_invoices', 'payer', ['split'])],
    ['a split is billed in split invoices', onlyWith('payer', 'split', 'pattern', ['split_invoices'])],
    // A refund needs money paid; a void needs none paid (Stripe voids only an unpaid invoice).
    ['a refund needs a payment', (r) => has(r, 'correction', ['refund_full', 'refund_part']) && has(r, 'paid', 'unpaid')],
    ['a void is of an unpaid invoice', (r) => has(r, 'correction', 'void') && has(r, 'paid', ['part_paid', 'paid_in_full'])],
  ],
};

// ---------------------------------------------------------------- 3. To-dos
const TODOS = {
  job: 'todos',
  title: 'To-dos: dates, times, repeats, priorities, clients, overdue',
  size: 220,
  seed: 4407,
  dims: {
    date: ['none', 'today', 'tomorrow', 'next_week', 'a_date'],
    time: ['none', 'morning', 'evening'],
    repeat: ['none', 'daily', 'every_monday', 'every_2_weeks_after_done', 'monthly'],
    priority: ['p1', 'p2', 'p3', 'p4'],
    about: ['none', 'client', 'lead'],
    overdue: ['no', 'yes'],
    from: ['todos_page', 'client_page', 'calendar'],
  },
  rules: [
    ['a time needs a date', (r) => has(r, 'date', 'none') && has(r, 'time', ['morning', 'evening'])],
    ['a repeat needs a date', (r) => has(r, 'date', 'none') && has(r, 'repeat', ['daily', 'every_monday', 'every_2_weeks_after_done', 'monthly'])],
    ['only a past date is overdue', (r) => has(r, 'overdue', 'yes') && has(r, 'date', ['none', 'today', 'tomorrow', 'next_week'])],
    ['added from the calendar has a date', (r) => has(r, 'from', 'calendar') && has(r, 'date', 'none')],
    ['added from a client page is about that client', (r) => has(r, 'from', 'client_page') && has(r, 'about', ['none', 'lead'])],
  ],
};

// ---------------------------------------------------------------- 3. Time zones
const TIME_ZONES = {
  job: 'timeZones',
  title: 'Time zones: every zone, travel and the clocks changing',
  size: 220,
  seed: 5507,
  dims: {
    place: Object.keys(PLACES).filter((p) => p !== 'traveller'),
    typed: ['city', 'region', 'abbreviation', 'iana'],
    when: ['ordinary', 'spring_gap', 'autumn_gap', 'southern_change'],
    coach: ['in_uk', 'abroad'],
    traveller: ['no', 'yes'],
    surface: ['add_client', 'booking', 'agreement', 'session_panel'],
  },
  rules: [],
};

export const SETS = { addClient: ADD_CLIENT, booking: BOOKING, invoicing: INVOICING, todos: TODOS, timeZones: TIME_ZONES };

export const invalidOf = (set) => (row) => set.rules.some(([, rule]) => rule(row));
export const ruleWords = (set) => set.rules.map(([words]) => words);

// ---------------------------------------------------------------- concrete facts for each row
const amounts = { GBP: 250, USD: 320, EUR: 290, CAD: 430, AUD: 480, AED: 1170 };
const BOOKING_PLACE = { uk: ['uk'], us_dst: ['us_eastern', 'us_central_dubuque', 'us_pacific'], us_no_dst: ['us_arizona'], gulf_india: ['dubai', 'india'], southern: ['new_zealand', 'australia'], traveller: ['traveller'] };

// Cycle 32 (NEXT.md 10 Dec 02:22 answer 3; working rule 6, "a client abroad"): an invoicing scenario's client lives
// where their currency is (a client paying in euros lives in France), so New invoice can open in it from their place,
// as Stripe opens an invoice in its customer's currency. Before, every invoicing client lived in London whatever they
// paid in, which no coach's records would say. A place of its own here, so Add client's and the time zones' places stay
// exactly as they were.
const INVOICE_PLACE = { GBP: 'uk', EUR: 'france', USD: 'us_eastern', CAD: 'canada', AUD: 'australia', AED: 'dubai' };
const EXTRA_PLACES = { france: { label: 'Lyon, France', zone: 'Europe/Paris', search: 'Lyon', region: 'France', abbr: 'CET', dst: true } };

function facts(set, row, n) {
  const rng = rngFrom(set.seed * 7919 + n);
  const out = { n };
  if (set.job === 'addClient' || set.job === 'booking' || set.job === 'invoicing' || set.job === 'todos' || set.job === 'timeZones') {
    const contact = row.contact || 'email_only';
    const who = personFor(contact, n + set.seed);
    // The other sets share the stand-in with Add client's 1,000: a middle initial of their own keeps every name unique
    // ("#Name" in a to-do, a name typed in New invoice, find exactly one client).
    const initial = { booking: 'B', invoicing: 'I', todos: 'T', timeZones: 'Z' }[set.job];
    if (initial && !who.oneName) who.name = who.name.replace(' ', ` ${initial}. `);
    else if (initial) who.name = `${who.name}${initial.toLowerCase()}a`;
    out.person = { name: who.name, first: who.first, oneName: Boolean(who.oneName), email: emailFor(who.name, n, set.job === 'addClient' ? '' : `${set.job.toLowerCase()}.`), mobile: contact === 'email_mobile' ? mobileFor(n) : null };
    if (contact === 'assistant_email') out.person.assistantEmail = emailFor(`assistant ${who.name}`, n);
  }
  const placeKey = set.job === 'booking' ? rng.pick(BOOKING_PLACE[row.where]) : set.job === 'invoicing' ? INVOICE_PLACE[row.currency || 'GBP'] : row.place || 'uk';
  out.place = { key: placeKey, ...(PLACES[placeKey] || EXTRA_PLACES[placeKey]) };
  // B396 (cycle 32; NEXT.md 10 Dec 02:22 answer 2): in the invoicing set each scenario has an organisation (and a
  // sponsor) of its own, named with its number, so no scenario ever sees another's billing profile, currency or billing
  // email (shared by name, "Quillon Analytics" was left in another scenario's currency: invoicing-0005's two extra
  // steps). The number sits in brackets at the end, so one name is never the start of another ("(s5)", "(s50)").
  // B433 (cycle 33; NEXT.md 10 Dec 09:22): Add client's too. Shared by name, whether "Fenwick Lantern Co" was already
  // made (with addClient-0011's billing email and currency) depended on which scenario reached the same stand-in first,
  // so 0041, 0048, 0073, 0087, 0105 and 0115 took one setup step more or fewer from one run of the same code to the
  // next (typing the billing email, or picking the currency), and 0041 sent its invoices to 0011's address.
  // B530 (cycle 39): and apart across the two sets, "(i18)" in invoicing and "(s18)" in Add client. With a coach for each
  // worker (lib/coach-rooms.mjs), invoicing-0018 found addClient-0018's sponsor of the same name, made by another
  // worker's coach, and the server rightly refused it ("That organisation isn't yours."); with one coach shared the two
  // scenarios had quietly shared it.
  const own = set.job === 'invoicing' ? ` (i${n})` : set.job === 'addClient' ? ` (s${n})` : '';
  if (row.payer && row.payer !== 'themselves' && row.payer !== 'pro_bono') out.organisation = `${ORGS[n % ORGS.length]}${own}`;
  if (row.payer === 'sponsor') out.sponsor = `${SPONSORS[n % SPONSORS.length]}${own}`;
  const cur = row.currency || 'GBP';
  out.money = { currency: cur, sessionPrice: amounts[cur], monthly: amounts[cur] * 3, total: amounts[cur] * 10 };
  return out;
}

/** The set's rows: { fast, full }, each row { id, values, facts }. Deterministic for the set's seed. */
export function buildSet(job) {
  const set = SETS[job];
  if (!set) throw new Error(`No scenario set "${job}". Sets: ${Object.keys(SETS).join(', ')}`);
  const invalid = invalidOf(set);
  const core = coveringRows(set.dims, { invalid, seed: set.seed });
  const extra = randomRows(set.dims, Math.max(0, set.size - core.length), { invalid, seed: set.seed + 1 });
  const all = [...core, ...extra].map((values, i) => ({ id: `${job}-${String(i + 1).padStart(4, '0')}`, core: i < core.length, values, facts: facts(set, values, i + 1) }));
  return { set, fast: all.filter((r) => r.core), full: all };
}

/** The coverage proof of a set's fast and full selections. */
export function proveSet(job) {
  const { set, fast, full } = buildSet(job);
  const invalid = invalidOf(set);
  return { job, fast: coverage(set.dims, fast.map((r) => r.values), invalid), full: coverage(set.dims, full.map((r) => r.values), invalid) };
}

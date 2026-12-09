// The nightly billing round (Phase 6b run 1, steps 4 to 6), once a day from the database's own scheduler (061's pg_cron
// job clarity-billing-nightly at 03:15 UTC, as 058; never a Vercel cron, coach-portal rule 22), with the scheduler's secret:
//
//   GET /api/billing-nightly   Authorization: Bearer <CRON_SECRET>
//
// For every active coach: the instalments that have fallen due drafted in Stripe (never sent: they wait for the coach's
// Send), and the overdue reminders drafted at 3, 7 and 14 days (never sent either; drafted without Stripe too, Stage D
// item 15: remindersNightly). Then Stripe's catch-up: the last 3
// days of its messages read back from Stripe and handled through the webhook's own rules, so a message that never
// arrived still lands and one that did is found already claimed (stripe_events). Then any payment still without the
// pounds that landed and Stripe's fee is looked up again (fillLanded). Nothing here sends anything.
//
// Phase 6b run 3 (065), in the same round (no new scheduler, coach-portal rule 22), with or without Stripe:
// - signing reminders drafted at 3 and 7 days while an agreement isn't signed (065's agreement_reminders, once each);
// - the first payment's reminder drafted 24 hours after signing while it isn't settled (brief item 10);
// - an unsigned agreement past its running-out day marked expired, and a quote past its valid day (both reopen in one step);
// - the European Central Bank's daily reference rates kept in fx_reference_rates (units to £1; the dirham by its peg).
// All drafts: the coach sends each with Send, from Needs you.
//
// Friday pack 2 (082): the stored files of a deleted account's coaching records, 6 years after the coaching ended,
// removed from storage (storageNightly).
//
// Environment variables (Vercel, Production): CRON_SECRET, STRIPE_SECRET_KEY (sk_test_…, or sk_live_… on the live site only), SUPABASE_SERVICE_ROLE_KEY.
import { NOT_ALLOWED, WRONG_METHOD, isScheduler } from './workshop-emails.js';
import { billing } from './coach-billing.js';
import { fillLanded, handleEvent, serverClient } from '../stripe-webhook.js';
import { planTeller } from '../_planEmails.js';
import { stripeApi, stripeKeyCheck } from '../../src/lib/billing/stripe.js';
import { dayIn, daysBetween, isZone } from '../../src/lib/time/index.js';
import { firstPayment } from '../../src/lib/agreements/settling.js';
import { fetchEcbRates } from '../../src/lib/fx/ecb.js';

export const config = { maxDuration: 300 };
const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const CATCH_UP_DAYS = 3;

/** One round, with the server's key and a Stripe (real or stand-in): what it drafted and caught up. */
export async function nightlyRound({ server, stripe, now = () => new Date(), tell = async () => {} }) {
  const out = { invoices: 0, reminders: 0, caughtUp: 0, landed: 0, problems: 0 };
  const { data: coaches } = await server.from('coaches').select('id, role, active').eq('active', true);
  for (const coach of (coaches || []).filter((c) => c.role !== 'partner')) {
    const b = billing({ server, stripe, coach, now });
    // 127: a Mark as settled whose Undo time has passed and that the 10-second job hasn't settled yet.
    try { out.settled = (out.settled || 0) + (await b.settleDue()).settled; } catch { out.problems += 1; }
    const { data: agreements } = await server.from('agreements').select('id').eq('coach_id', coach.id).eq('status', 'signed');
    for (const a of agreements || []) {
      try { out.invoices += (await b.draft(a.id)).drafted; } catch { out.problems += 1; }
    }
    try { out.reminders += (await b.draftReminders()).drafted; } catch { out.problems += 1; }
  }
  const since = new Date(now().getTime() - CATCH_UP_DAYS * 86400000).toISOString();
  const { data: events } = await stripe.events({ since });
  // Oldest first, as Stripe sent them; each is claimed once, whoever handles it first.
  for (const e of [...(events || [])].sort((x, y) => (x.created || 0) - (y.created || 0))) {
    try { if ((await handleEvent(server, e, stripe, tell)) === 'handled') out.caughtUp += 1; } catch { out.problems += 1; }
  }
  // Payments still without the pounds that landed and Stripe's fee (Stripe couldn't be asked when they came in).
  try { out.landed = await fillLanded({ server, stripe, now }); } catch { out.problems += 1; }
  return out;
}

/**
 * The overdue reminders alone, for every active coach (Stage D, item 15). They need no Stripe, so they are drafted
 * even when Stripe isn't connected (the round above, which also drafts them, runs only with Stripe's key): an invoice
 * first seen 9 days overdue gets its 7-day reminder at once, the latest one only. Sends nothing.
 */
export async function remindersNightly({ server, now = () => new Date() }) {
  const out = { reminders: 0, problems: 0 };
  const { data: coaches } = await server.from('coaches').select('id, role, active').eq('active', true);
  for (const coach of coaches || []) {
    try { out.reminders += (await billing({ server, stripe: null, coach, now }).draftReminders()).drafted; } catch { out.problems += 1; }
  }
  return out;
}

const LONDON = 'Europe/London';
const FIRST_KINDS = ['first_payment', 'deposit', 'instalment'];

/**
 * The agreements' part of the round (065): drafts, running out and the day's reference rates. Sends nothing.
 * @returns {Promise<{ signReminders: number, firstPayment: number, expired: number, quotesExpired: number, rates: number, problems: number }>}
 */
export async function agreementsNightly({ server, now = () => new Date(), fetcher = globalThis.fetch, fetchRates = fetchEcbRates }) {
  const out = { signReminders: 0, firstPayment: 0, expired: 0, quotesExpired: 0, rates: 0, problems: 0 };
  const today = dayIn(LONDON, now());
  const draft = async (coachId, versionId, kind) => {
    const r = await server.from('agreement_reminders').upsert({ coach_id: coachId, version_id: versionId, kind }, { onConflict: 'version_id,kind', ignoreDuplicates: true }).select('id');
    return !r.error && Boolean(r.data?.length);
  };
  try {
    // Sent and not signed: reminders at 3 and 7 days, or run out.
    const { data: waiting } = await server.from('agreement_versions').select('id, coach_id, agreement_id, version, sent_at, expires_on, send_as, status, client_signed_at')
      .eq('status', 'sent').is('client_signed_at', null);
    const agIds = [...new Set((waiting || []).map((v) => v.agreement_id))];
    const { data: ags } = agIds.length ? await server.from('agreements').select('id, kind, status, current_version').in('id', agIds) : { data: [] };
    const agOf = new Map((ags || []).map((a) => [a.id, a]));
    // The 3 and 7 days are counted on the coach's own calendar (Settings' time zone, else UK time): the reminder is
    // drafted for the coach (the Friday pack, part 1). Running out stays on UK time, as the client's link has it.
    const coachIds = [...new Set((waiting || []).map((v) => v.coach_id).filter(Boolean))];
    const zoneOf = new Map();
    if (coachIds.length) {
      try {
        const { data: zones } = await server.from('coach_settings').select('coach_id, time_zone').in('coach_id', coachIds);
        for (const z of zones || []) if (isZone(z.time_zone)) zoneOf.set(z.coach_id, z.time_zone);
      } catch { /* UK time, as before */ }
    }
    for (const v of waiting || []) {
      const a = agOf.get(v.agreement_id);
      // B304 (cycle 30): an organisation's agreement waiting for its sponsor is reminded too (its page says so), sent
      // with the sponsor's own link (coach-agreements.js _sponsorSigner).
      if (!a || !['coaching', 'sponsor'].includes(a.kind) || a.status !== 'sent' || a.current_version !== v.version || !v.sent_at) continue;
      if (v.expires_on && v.expires_on < today) {
        const r = await server.from('agreements').update({ status: 'expired' }).eq('id', a.id).eq('status', 'sent').select('id');
        if (r.data?.length) out.expired += 1;
        continue;
      }
      const zone = zoneOf.get(v.coach_id) || LONDON;
      const days = daysBetween(dayIn(zone, new Date(v.sent_at)), dayIn(zone, now()));
      const kind = days >= 7 ? 'sign_7' : days >= 3 ? 'sign_3' : null;
      if (kind && (await draft(v.coach_id, v.id, kind))) out.signReminders += 1;
    }
  } catch { out.problems += 1; }
  try {
    // Signed over 24 hours ago (within the last 30 days), self-funded, and the first payment isn't settled.
    const since = new Date(now().getTime() - 30 * 86400000).toISOString();
    const before = new Date(now().getTime() - 86400000).toISOString();
    const { data: signed } = await server.from('agreement_versions').select('id, coach_id, agreement_id, version, terms, funded_by, settle_choice, client_signed_at')
      .eq('status', 'signed').is('funded_by', null).gte('client_signed_at', since).lte('client_signed_at', before);
    for (const v of signed || []) {
      if (!v.terms?.kind) continue; // 065's builder versions only: run 1's are invoiced as before
      // An amendment (an earlier version was signed) makes no new first payment (agreements rule 12), and a running
      // agreement only: never a cancelled or ended one.
      const { data: ag } = await server.from('agreements').select('status').eq('id', v.agreement_id).maybeSingle();
      if (ag?.status !== 'signed') continue;
      // An amendment (an earlier version was signed) makes no new first payment (agreements rule 12), but the first
      // signing's is still due until it is settled (the break-it tester, run 3, finding 2): the reminder is drafted on
      // the version signed now, with the first signing's amount, once that first signing is a day old.
      const { data: earlier } = await server.from('agreement_versions').select('id, version, terms, funded_by, settle_choice, client_signed_at')
        .eq('agreement_id', v.agreement_id).lt('version', v.version).not('client_signed_at', 'is', null).order('version', { ascending: true }).limit(1);
      const first = earlier?.[0] || v;
      if (first.funded_by || !first.terms?.kind || !(Date.parse(first.client_signed_at) <= Date.parse(before))) continue;
      if (!(firstPayment({ ...first.terms, fundedBy: null }, first.settle_choice || 'upfront', first.terms.extrasChosen || []) > 0)) continue;
      const { data: invs } = await server.from('invoices').select('status, kind, instalment_n').eq('agreement_id', v.agreement_id);
      if ((invs || []).some((i) => FIRST_KINDS.includes(i.kind) && i.instalment_n === 1 && i.status === 'paid')) continue;
      if (await draft(v.coach_id, v.id, 'first_payment')) out.firstPayment += 1;
    }
  } catch { out.problems += 1; }
  try {
    const r = await server.from('agreement_quotes').update({ status: 'expired' }).eq('status', 'sent').lt('valid_until', today).select('id');
    out.quotesExpired = r.data?.length || 0;
  } catch { out.problems += 1; }
  try {
    const rows = await fetchRates({ fetcher, now });
    if (rows.length) {
      const r = await server.from('fx_reference_rates').upsert(rows, { onConflict: 'day,currency' }).select('currency');
      if (r.error) out.problems += 1; else out.rates = r.data?.length || rows.length;
    }
  } catch { out.problems += 1; }
  return out;
}

/**
 * 082: the stored files of deleted coaching records, removed from storage. The database queues them
 * (storage_purge_queue) when the 6 years end; each is removed here and then taken off the queue. A file already gone
 * counts as removed; one storage refuses stays queued for the next night.
 */
export async function storageNightly({ server, limit = 1000, chunk = 100 }) {
  const out = { filesRemoved: 0, problems: 0 };
  const { data: rows, error } = await server.from('storage_purge_queue').select('id, bucket, path').order('id').limit(limit);
  if (error) { out.problems += 1; return out; }
  const byBucket = new Map();
  for (const r of rows || []) {
    if (!byBucket.has(r.bucket)) byBucket.set(r.bucket, []);
    byBucket.get(r.bucket).push(r);
  }
  for (const [bucket, list] of byBucket) {
    for (let i = 0; i < list.length; i += chunk) {
      const part = list.slice(i, i + chunk);
      try {
        const { error: gone } = await server.storage.from(bucket).remove(part.map((r) => r.path));
        if (gone) { out.problems += 1; continue; }
        const { error: off } = await server.from('storage_purge_queue').delete().in('id', part.map((r) => r.id));
        if (off) out.problems += 1; else out.filesRemoved += part.length;
      } catch { out.problems += 1; }
    }
  }
  return out;
}

export default async function handler(req, res, env = process.env) {
  if (req.method !== 'GET') return reply(res, 405, { ...WRONG_METHOD });
  // Anyone but the scheduler, on every deployment: 401 and a plain refusal (as coach-reminders and workshop-emails).
  if (!isScheduler(req.headers?.authorization, env.CRON_SECRET)) return reply(res, 401, { ...NOT_ALLOWED });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 200, { ok: false, reason: 'not_connected' });
  try {
    const server = serverClient(env);
    // The agreements' drafts and the reference rates need no Stripe; the invoices' part does.
    const agreements = await agreementsNightly({ server });
    // 082's files, removed whatever Stripe's state.
    const files = await storageNightly({ server }).catch(() => ({ filesRemoved: 0, problems: 1 }));
    // A live key only on the live site (the Friday pack, part 2): elsewhere it is refused and never used.
    const check = stripeKeyCheck(env);
    if (!check.ok) return reply(res, 200, { ok: false, reason: check.reason, agreements, files, ...(await remindersNightly({ server })) });
    return reply(res, 200, { ok: true, ...(await nightlyRound({ server, stripe: stripeApi(env.STRIPE_SECRET_KEY, undefined, env), tell: planTeller(env, server) })), agreements, files });
  } catch {
    return reply(res, 500, { ok: false });
  }
}

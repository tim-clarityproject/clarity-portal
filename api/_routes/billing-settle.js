// Mark as settled, settled on the server once its Undo has had its time (cycle 6, 22a; migration 127; NEXT.md 8 Dec
// 08:35 answer 1). Asked by the database's own scheduler (127's pg_cron job clarity-settle-pending, every 10 seconds,
// through pg_net and only when a mark is due; never a Vercel cron, coach-portal rule 22), with the scheduler's secret:
//
//   GET /api/billing-settle   Authorization: Bearer <CRON_SECRET>
//
// For every coach with a pending mark whose moment has come: Stripe's "paid outside of Stripe", the payment and the
// invoice settled (coach-billing.js's settleDue), so closing the tab inside the 12 seconds still settles it, as Gmail's
// Undo send sends from its servers. Nothing is emailed. The nightly round settles any left over too.
//
// Environment variables (Vercel, Production): CRON_SECRET, STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY.
import { NOT_ALLOWED, WRONG_METHOD, isScheduler } from './workshop-emails.js';
import { billing } from './coach-billing.js';
import { serverClient } from '../stripe-webhook.js';
import { stripeApi, stripeKeyCheck } from '../../src/lib/billing/stripe.js';

export const config = { maxDuration: 60 };
const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };

/** Every coach's pending marks that are due, settled now. Answers { settled, problems }. */
export async function settlePendingRound({ server, stripe, now = () => new Date() }) {
  const out = { settled: 0, problems: 0 };
  const { data: due, error } = await server.from('invoices').select('coach_id').not('settle_due_at', 'is', null).lte('settle_due_at', now().toISOString()).limit(500);
  if (error) { out.problems += 1; return out; }
  const coachIds = [...new Set((due || []).map((r) => r.coach_id).filter(Boolean))];
  if (!coachIds.length) return out;
  const { data: coaches } = await server.from('coaches').select('id, role, active, user_id').in('id', coachIds);
  for (const coach of coaches || []) {
    try { out.settled += (await billing({ server, stripe, coach, now }).settleDue()).settled; } catch { out.problems += 1; }
  }
  return out;
}

export default async function handler(req, res, env = process.env) {
  if (req.method !== 'GET') return reply(res, 405, { ...WRONG_METHOD });
  if (!isScheduler(req.headers?.authorization, env.CRON_SECRET)) return reply(res, 401, { ...NOT_ALLOWED });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 200, { ok: false, reason: 'not_connected' });
  const check = stripeKeyCheck(env);
  if (!check.ok) return reply(res, 200, { ok: false, reason: check.reason });
  try {
    return reply(res, 200, { ok: true, ...(await settlePendingRound({ server: serverClient(env), stripe: stripeApi(env.STRIPE_SECRET_KEY, undefined, env) })) });
  } catch {
    return reply(res, 500, { ok: false });
  }
}

// The server's own invoice steps on the LOCAL STAND-IN (follow-up 17, item 3). tests/scale/stack.mjs calls this for
// POST /standin/v1/billing (the app's askClient.js sends an engagement's draft there off the live site), so the browser
// suite drafts, reviews and sends an invoice through the real api/_routes/coach-billing.js against the stand-in's
// database: its checks, its invoice row, its invoice_sources, its due day and its invoice email. Only Stripe and the
// email provider are stood in: Stripe answers with made-up ids and a CLARITY- number, and each email the server would
// send is written to a JSON file (STANDIN_SENT, default <tmp>/clarity-standin-sent.json) instead, for the suite to read.
// Never anything hosted: the URL is the stand-in's own (127.0.0.1).
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { askedFor, billing } from '../../api/_routes/coach-billing.js';

export const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

let numbered = 0;
const stripeStandIn = () => ({
  real: false,
  customer: async () => ({ id: `cus_standin_${randomUUID().slice(0, 8)}` }),
  draftInvoice: async () => ({ id: `in_standin_${randomUUID().slice(0, 12)}` }),
  dueDate: async () => ({}),
  purchaseOrder: async () => ({}),
  finalize: async (id) => { numbered += 1; return { id, status: 'open', number: `CLARITY-${String(8000 + (Date.now() % 1000) * 10 + numbered)}`, hosted_invoice_url: `https://invoice.stripe.com/i/${id}`, due_date: null }; },
  retrieve: async () => null,
  void: async () => ({}),
});

/**
 * One billing ask, as the coach whose user id is `sub`, on the stand-in at `base` with the server's key.
 * Answers what the route would: { ok: true, … } or { ok: false, message }.
 */
export async function billingOnStandIn({ base, serviceKey, sub, body }) {
  const asked = askedFor(body);
  if (!asked) return { ok: false, message: 'That didn’t work. Try again in a moment.' };
  const server = createClient(base, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: coach } = await server.from('coaches').select('id, role, active, user_id').eq('user_id', sub).maybeSingle();
  if (!coach?.active || coach.role === 'partner') return { ok: false, message: 'Only a coach can do that.' };
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'standin', COACH_EMAIL_FROM: 'The Clarity Portal <noreply@example.invalid>' };
  const send = async (_env, m) => {
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), { to: m.to, subject: m.doc?.subject || null, fromName: m.fromName || null, replyTo: m.replyTo || null,
      files: (m.files || []).map((f) => f.filename), at: new Date().toISOString() }], null, 1));
    return 'sent';
  };
  const b = billing({ server, stripe: stripeStandIn(), coach, env, send, origin: 'http://localhost' });
  try {
    if (asked.kind === 'one_off') { const made = await b.oneOff(asked); return { ok: true, ...made, invoice: await b.invoiceRow(made.id) }; }
    if (asked.kind === 'send') { const sent = await b.send(asked.id, { poNumber: asked.poNumber || null }); return { ok: true, ...sent, invoice: await b.invoiceRow(asked.id) }; }
    return { ok: false, message: 'not in the local stand-in' };
  } catch (e) {
    return { ok: false, ...(e?.calm ? { calm: true } : {}), message: e?.status ? e.message : 'That didn’t work. Try again in a moment.' };
  }
}

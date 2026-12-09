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
import { askedFor, billing, sendReminder, settleOpts, tellOpts } from '../../api/_routes/coach-billing.js';
import { settlePendingRound } from '../../api/_routes/billing-settle.js';
import { remindersNightly } from '../../api/_routes/billing-nightly.js';

export const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

let numbered = 0;
// Stripe credit notes for every refund (NEXT.md 21:25, item 3): `retrieve('invoice', id)` answers the invoice's own
// PaymentIntent as Stripe would, read from the payment the stand-in keeps for it, except a payment whose id starts
// pi_sep_ (a separate PaymentIntent, as a suite names one); a credit note is numbered as Stripe numbers one, the
// invoice's number then -CN-01, -CN-02 (counted from the credit notes already kept with that number).
const stripeStandIn = (server) => ({
  real: false,
  customer: async () => ({ id: `cus_standin_${randomUUID().slice(0, 8)}` }),
  draftInvoice: async () => ({ id: `in_standin_${randomUUID().slice(0, 12)}` }),
  dueDate: async () => ({}),
  purchaseOrder: async () => ({}),
  finalize: async (id) => { numbered += 1; return { id, status: 'open', number: `CLARITY-${String(8000 + (Date.now() % 1000) * 10 + numbered)}`, hosted_invoice_url: `https://invoice.stripe.com/i/${id}`, due_date: null }; },
  retrieve: async (kind, id) => {
    if (kind !== 'invoice' || !server) return null;
    const { data: inv } = await server.from('invoices').select('id, status, stripe_number').eq('stripe_invoice_id', id).maybeSingle();
    if (!inv) return null;
    const { data: pays } = await server.from('payments').select('stripe_id').eq('invoice_id', inv.id).order('paid_at').limit(1);
    const pi = pays?.[0]?.stripe_id || null;
    return { id, object: 'invoice', status: inv.status === 'paid' ? 'paid' : 'open', number: inv.stripe_number || null, payment_intent: pi && !/^pi_sep_/.test(pi) ? pi : null };
  },
  void: async (id) => { stripeCalls.push({ call: 'void', id }); return { id, status: 'void' }; },
  // Cycle 2, B5: a draft deleted (Delete draft, or the old one an Edit replaces).
  deleteDraft: async (id) => { stripeCalls.push({ call: 'delete_draft', id }); return { id, deleted: true }; },
  // FM10 (7 Dec): a paid one-off refunded (part or whole) and a sent one voided go through the server's own code.
  markPaidByHand: async (id) => { stripeCalls.push({ call: 'pay', id }); return { id, status: 'paid' }; },
  refund: async ({ paymentIntent, amount, reason = null, metadata = null }, idem) => { stripeCalls.push({ call: 'refund', paymentIntent, amount, reason, metadata, idem }); return { id: `re_standin_${randomUUID().slice(0, 12)}`, amount }; },
  creditNote: async ({ invoice, amount, memo, reason = null, outOfBand = false, refundAmount = null }, idem) => {
    stripeCalls.push({ call: 'credit_note', invoice, amount, memo, reason, outOfBand, refundAmount, idem });
    let number = null;
    if (server) {
      const { data: inv } = await server.from('invoices').select('id, stripe_number').eq('stripe_invoice_id', invoice).maybeSingle();
      if (inv?.stripe_number) {
        const { data: had } = await server.from('credit_notes').select('number').eq('invoice_id', inv.id).like('number', `${inv.stripe_number}-CN-%`);
        number = `${inv.stripe_number}-CN-${String((had || []).length + 1).padStart(2, '0')}`;
      }
    }
    return { id: `cn_standin_${randomUUID().slice(0, 12)}`, object: 'credit_note', amount, number, refund_amount: refundAmount || null, out_of_band_amount: !refundAmount && outOfBand ? amount : null,
      refund: refundAmount ? `re_standin_${randomUUID().slice(0, 12)}` : null };
  },
  // Refund, told (7 Dec): Stripe's test card's last four, so the credit note email names the card. As Stripe's own
  // (the charge's card details), only for a payment taken by card: any other way gives none (cycle 4, B33).
  cardLast4: async (paymentIntent) => {
    if (!server) return '4242';
    const { data: pays } = await server.from('payments').select('method').eq('stripe_id', paymentIntent).limit(1);
    return pays?.[0]?.method === 'card' ? '4242' : null;
  },
});
/** What Stripe was asked, in order, for a suite to check (this process's only; the stand-in runs in stack.mjs). */
export const stripeCalls = [];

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
    // The email's words too (Refund and Void, told), and each attachment's size, so a suite can check the PDF went.
    const words = (m.doc?.blocks || []).filter(Boolean).map((x) => x.text || x.label || '').filter(Boolean);
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), { to: m.to, cc: m.cc || null, subject: m.doc?.subject || null, fromName: m.fromName || null, replyTo: m.replyTo || null,
      files: (m.files || []).map((f) => f.filename), fileBytes: (m.files || []).map((f) => Math.floor(String(f.content || '').length * 0.75)), words, at: new Date().toISOString() }], null, 1));
    return 'sent';
  };
  const b = billing({ server, stripe: stripeStandIn(server), coach, env, send, origin: 'http://localhost' });
  try {
    // B198 (cycle 23): Add bank payment through the server's own code, a picked invoice settled by the stand-in's round.
    if (asked.kind === 'bank_payment') return { ok: true, ...(await b.bankPayment(asked)) };
    // B266: Download the PDF, the kept file from the stand-in's own file store (stack.mjs's /storage/v1).
    if (asked.kind === 'invoice_pdf') return { ok: true, ...(await b.invoicePdfFile(asked.id)) };
    if (asked.kind === 'one_off') { const made = await b.oneOff(asked); return { ok: true, ...made, invoice: await b.invoiceRow(made.id) }; }
    if (asked.kind === 'send') { const sent = await b.send(asked.id, { poNumber: asked.poNumber || null }); return { ok: true, ...sent, invoice: await b.invoiceRow(asked.id) }; }
    // Cycle 6, 22a on the server (127): Mark as settled keeps a pending mark; the stand-in's own round (settlePendingOnStandIn,
    // every 2 seconds in stack.mjs) settles it once its 12 seconds have passed, as pg_cron's job does on Supabase.
    if (asked.kind === 'paid_by_hand') return { ok: true, ...(await b.markSettled(asked.id, asked.landedMinor ?? null, settleOpts(asked))), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'settle_undo') return { ok: true, ...(await b.undoSettle(asked.id)), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'refund' || asked.kind === 'credit') return { ok: true, ...(await b.refundOrCredit(asked.id, asked.kind, asked.amount, asked.reason, tellOpts(asked))), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'lower') return { ok: true, ...(await b.lowerOwed(asked.id, asked.amount, tellOpts(asked))), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'void') return { ok: true, ...(await b.voidInvoice(asked.id, { tell: asked.tell === true, sessions: asked.sessions || null })), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'delete_draft') return { ok: true, ...(await b.deleteDraft(asked.id)) };
    if (asked.kind === 'skip_draft') return { ok: true, ...(await b.skipDraft(asked.id)), invoice: await b.invoiceRow(asked.id) };
    if (asked.kind === 'edit_draft') { const kept = await b.editDraft(asked); return { ok: true, ...kept, invoice: await b.invoiceRow(kept.id) }; }
    // Cycle 5 (the sweep's C62 and M38): a block of hours' top-up invoice and an invoice reminder, through the server's
    // own code, so Needs you's Send top-up invoice and Send a reminder can be walked to the email on the stand-in.
    const run065 = {
      top_up: () => b.topUp(asked), delivered_invoice: () => b.deliveredInvoice(asked), org_invoice_preview: () => b.orgInvoicePreview(asked),
      org_invoice_send: () => b.orgInvoiceSend(asked), mark_uploaded: () => b.markUploaded(asked.id),
    }[asked.kind];
    if (run065) return { ok: true, ...(await run065()) };
    if (asked.kind === 'send_reminder') {
      let reminderId = asked.id;
      if (asked.owedBy) {
        const owed = await b.draftOwedReminder(asked.id, { anyTime: asked.anyTime === true }); // as the route does (coach-billing.js), so Send a reminder now can be walked before the due day
        if (owed.settled) return { ok: true, sent: false, settled: true };
        if (!owed.reminderId) return { ok: false, calm: true, message: 'No reminder is due on this invoice yet.' };
        reminderId = owed.reminderId;
      }
      const r = await b.reminderToSend(reminderId, { again: asked.again === true });
      if (r.noAddress) return { ok: false, calm: true, message: 'This invoice has no email address to send a reminder to, so add one and try again.' };
      if (!r.reminder) return { ok: true, sent: false, already: Boolean(r.already), settled: Boolean(r.settled) };
      // The email the server would send, written to the sent file (Resend stood in by `fetcher`).
      const fetcher = async (_url, init) => { const m = JSON.parse(init.body); writeFileSync(SENT_FILE, JSON.stringify([...readSent(), { to: m.to?.[0] || null, subject: m.subject || null, kind: 'invoice_reminder', words: String(m.text || '').split('\n').filter(Boolean), at: new Date().toISOString() }], null, 1)); return { ok: true, status: 200 }; };
      const outcome = await sendReminder(env, server, coach, { ...r, reminder: { ...r.reminder, text: asked.text || null } }, { fetcher });
      if (outcome === 'sent') { await b.reminderSent(r); return { ok: true, sent: true }; }
      return { ok: false, message: outcome === 'refused' ? 'That reminder didn’t send. Check your connection and try again.' : 'We couldn’t confirm that reminder went. Check before sending again.' };
    }
    return { ok: false, message: 'not in the local stand-in' };
  } catch (e) {
    // A refusal the server words (e.status) is shown as it is, never taken for a stand-in "done" (askClient's localWrite).
    return { ok: false, ...(e?.calm || e?.status ? { calm: true } : {}), message: e?.status ? e.message : 'That didn’t work. Try again in a moment.' };
  }
}

/**
 * The scheduler's two billing jobs on the stand-in (cycle 6): the pending Mark as settled marks whose 12 seconds have
 * passed, settled through the server's own round (api/_routes/billing-settle.js, as 127's pg_cron job asks it every 10
 * seconds on Supabase), and, with `reminders`, the overdue reminders drafted as the nightly round drafts them (B55: a
 * page never drafts them). Stripe stood in. Answers { settled, problems, reminders? }.
 */
export async function scheduledOnStandIn({ base, serviceKey, reminders = false, now = () => new Date() }) {
  const server = createClient(base, serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { 'x-standin-job': '1' } } });
  const out = await settlePendingRound({ server, stripe: stripeStandIn(server), now });
  if (reminders) Object.assign(out, await remindersNightly({ server, now }));
  return out;
}

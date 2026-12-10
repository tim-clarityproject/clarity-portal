// The emails after work is saved from a coach's standing tool link (175, 186; NEXT.md 9 Dec 17:55), written once for
// the live route (api/_routes/guest-copy.js) and the local stand-in's copy of it (tests/guests/tool-return-standin.mjs),
// so the stand-in's sent file holds exactly what the live site would send. The file name starts with an underscore so
// Vercel does not publish it as a route.
//
//   kind 'return'       the browser just saved (tool_link_save): the one-time link back to the person (a Health Check's
//                       with its results PDF, rule 22), then, for a Health Check they share, the coach's results email
//                       (rule 12), once
//   kind 'return-used'  a used one-time link asked for a new one (tool_link_send_new): the new link only
//   kind 'coach'        a saved Health Check switched back to You and Tim: the coach's results email, if it never went
//
// `rpc(name, args)` asks the database with the server's key; `send({ to, subject, html, text, attachments })` sends;
// `makePdf(data, savedAt)` makes the results PDF. Answers { status, body } for the route to reply with.

import { oneAddress, returnLinkEmail } from './_guestEmails.js';
import { completionSummary, straightInCoachEmail, ukDateTime } from './_alignmentEmails.js';

const HEX64 = /^[0-9a-f]{64}$/;
const BACK = /^\/t\/back\/[0-9a-f]{64}$/;

export async function toolReturnSend({ kind, secret, rpc, send, origin, makePdf = null }) {
  if (!['return', 'return-used', 'coach'].includes(kind) || typeof secret !== 'string' || !HEX64.test(secret)) {
    return { status: 400, body: { ok: false, sent: false, error: 'invalid' } };
  }
  let sent = false;
  if (kind !== 'coach') {
    let taken;
    try {
      taken = kind === 'return'
        ? await rpc('tool_link_outbox_take', { p_view: secret })
        : await rpc('tool_link_outbox_take_used', { p_token: secret });
    } catch (e) {
      if (e?.status === 404) return { status: 200, body: { ok: false, sent: false } };
      return { status: 502, body: { ok: false, sent: false } };
    }
    const to = oneAddress(taken?.email);
    if (!taken || taken.ok !== true || !to || !BACK.test(`${taken.link_path || ''}`)) return { status: 200, body: { ok: false, sent: false } };
    let pdf = null;
    if (taken.tool === 'health-check' && taken.form_data && makePdf) {
      try { pdf = await makePdf(taken.form_data, taken.saved_at || null); } catch { pdf = null; /* the email still goes, and claims no PDF */ }
    }
    // B446: "Create my free account" only for an email with no account (197's has_account; before 197 it isn't said, so
    // it's offered, and the page it opens offers Sign in instead for an account).
    const made = returnLinkEmail({ link: `${origin}${taken.link_path}`, toolLabel: taken.tool_label, coachName: taken.coach_name, attached: Boolean(pdf), account: taken.has_account === true });
    if (pdf) made.attachments = [...(made.attachments || []), { filename: pdf.fileName, content: Buffer.from(pdf.bytes).toString('base64'), content_type: 'application/pdf' }];
    try {
      await send({ to, ...made });
    } catch {
      return { status: 502, body: { ok: false, sent: false } };
    }
    sent = true;
  }
  if (kind === 'return' || kind === 'coach') {
    const told = await tellCoach({ view: secret, rpc, send, origin });
    if (kind === 'coach') return { status: 200, body: { ok: true, sent: told } };
  }
  return { status: 200, body: { ok: true, sent } };
}

// The coach's results email (rule 12): only for a Health Check shared with them, once (tool_link_coach_take marks it);
// one that doesn't go is put back to be tried again.
async function tellCoach({ view, rpc, send, origin }) {
  let c;
  try { c = await rpc('tool_link_coach_take', { p_view: view }); } catch { return false; }
  if (!c || c.ok !== true) return false;
  const to = oneAddress(c.coach_email);
  try {
    if (!to) throw new Error('no coach email');
    const data = c.form_data && typeof c.form_data === 'object' ? c.form_data : {};
    const saved = c.saved_at || new Date().toISOString();
    await send({
      to,
      ...straightInCoachEmail({
        link: `${origin}/coach/tools/saved/${c.save_id}`,
        clientName: c.client_name || null,
        respondentEmail: c.respondent_email,
        completedText: ukDateTime(saved),
        objective: data.objective || '',
        summary: completionSummary(data, saved),
      }),
    });
    return true;
  } catch {
    try { await rpc('tool_link_coach_untold', { p_save: c.save_id }); } catch { /* nothing more to do */ }
    return false;
  }
}

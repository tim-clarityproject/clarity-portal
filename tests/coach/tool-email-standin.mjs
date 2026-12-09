// "Email it to Sam" on the LOCAL STAND-IN (CM; NEXT.md 8 Dec 00:35 answer 7). tests/scale/stack.mjs calls this for
// POST /standin/v1/tool-email (the app's emailGuestLink asks there when no /api answers, off the live site), so the
// browser suite presses Email it and the server's own code (api/_routes/coach-send.js's toolLinkSend) reads the link as
// the signed-in coach (078's guest_link_copy, their row rules), makes the email through the one template and records
// it (116's guest_link_emailed). Only the email provider is stood in: each email is written to the JSON file
// STANDIN_SENT (default <tmp>/clarity-standin-sent.json), never sent. Never anything hosted: the base is 127.0.0.1.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { toolLinkSend } from '../../api/_routes/coach-send.js';
import { renderEmail } from '../../src/lib/email/template.js';

export const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

/** The portal's own address for the email's link: the app's origin on this machine (localhost with its port), else live's. */
export const standInOrigin = (origin) => (/^http:\/\/localhost:\d{2,5}$/.test(String(origin || '')) ? origin : 'https://portal.theclarityproject.co.uk');

/** One Email it, as the coach whose sign-in is `token`. Answers what the route would: { sent: true } or { sent: false, … }. */
export async function toolEmailOnStandIn({ base, token, sub, body, origin }) {
  const linkId = String(body?.linkId || '');
  if (body?.kind !== 'tool_link' || !/^[0-9a-f-]{36}$/.test(linkId)) return { sent: false, message: 'That didn’t work. Try again in a moment.' };
  const asCaller = createClient(base, token, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const send = async (_env, m) => {
    const { subject, text } = renderEmail(m.doc);
    const blocks = (m.doc?.blocks || []).filter(Boolean);
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), {
      kind: 'tool_link', to: m.to, subject, fromName: m.fromName || null, replyTo: m.replyTo || null,
      words: blocks.map((x) => x.text || x.label || '').filter(Boolean), link: blocks.find((x) => x.type === 'button')?.href || null,
      details: blocks.find((x) => x.type === 'details')?.rows || [], text, at: new Date().toISOString(),
    }], null, 1));
    return 'sent';
  };
  const out = await toolLinkSend({ asCaller, userId: sub, linkId, origin: standInOrigin(origin), env: {}, send });
  return out.body;
}

/**
 * Offer times by email on the LOCAL STAND-IN (B202, cycle 24): the server's own offerTimesSend (api/_routes/coach-send.js)
 * as the signed-in coach, the email written to STANDIN_SENT with each time's link, never sent.
 */
export async function offerEmailOnStandIn({ base, token, sub, email = null, body, origin }) {
  const linkId = String(body?.linkId || '');
  if (body?.kind !== 'offer_times' || !/^[0-9a-f-]{36}$/.test(linkId)) return { sent: false, message: 'That didn’t work. Try again in a moment.' };
  const { offerTimesSend } = await import('../../api/_routes/coach-send.js');
  const asCaller = createClient(base, token, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const send = async (_env, m) => {
    const { subject, text } = renderEmail(m.doc);
    const blocks = (m.doc?.blocks || []).filter(Boolean);
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), {
      kind: 'offer_times', to: m.to, subject, fromName: m.fromName || null, replyTo: m.replyTo || null,
      words: blocks.map((x) => x.text || x.label || '').filter(Boolean), links: blocks.filter((x) => x.type === 'link').map((x) => ({ label: x.label, href: x.href })),
      text, at: new Date().toISOString(),
    }], null, 1));
    return 'sent';
  };
  const out = await offerTimesSend({ asCaller, userId: sub, userEmail: email, linkId, origin: standInOrigin(origin), env: {}, send });
  return out.body;
}

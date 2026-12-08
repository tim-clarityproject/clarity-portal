// The partner agreement's signed copies on the LOCAL STAND-IN (B136; NEXT.md 8 Dec 11:22). tests/scale/stack.mjs calls
// this for POST /__partner-agreement with the partner's own sign-in, after she has signed (092's partner_agreement_sign):
// the server's own code (api/_routes/partner-agreement.js's finishSigning) reads her record as her, makes and keeps the
// PDF with the server's key, notes the owner in the portal and sends the two emails, each with the PDF. Only the email
// provider is stood in: each email is written to STANDIN_SENT (default <tmp>/clarity-standin-sent.json), never sent, so
// a suite reads who got what. The send gate is the live site's (finishSigning sends only there), so the env passed to it
// says production; nothing can leave this machine, as `send` is the only way out. Never anything hosted: 127.0.0.1 only.
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { finishSigning } from '../../api/_routes/partner-agreement.js';
import { SENT_FILE } from '../coach/tool-email-standin.mjs';

const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

export async function partnerAgreementOnStandIn({ base, token, serviceKey, version }) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return { ok: false };
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const caller = createClient(base, token, { ...opts, global: { headers: { Authorization: `Bearer ${token}` } } });
  const server = createClient(base, serviceKey, opts);
  const send = async (_env, m) => {
    // finishSigning hands over what emailFrom made (subject, html, text, attachments): kept as it would go.
    const { subject, text } = m;
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), {
      kind: 'partner_agreement', to: m.to, subject, fromName: m.fromName || null,
      files: (m.attachments || []).filter((a) => a.content_type === 'application/pdf').map((a) => ({ filename: a.filename, content_type: a.content_type, pdf: Buffer.from(a.content || '', 'base64').subarray(0, 5).toString('latin1') === '%PDF-' })),
      text, at: new Date().toISOString(),
    }], null, 1));
    return 'sent';
  };
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'stand-in', COACH_EMAIL_FROM: 'no-reply@example.invalid', SUPABASE_URL: base };
  const out = await finishSigning({ env, token, version, caller, server, send });
  return { status: out.status, ...out.body };
}

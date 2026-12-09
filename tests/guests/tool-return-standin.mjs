// The emails after Save on a straight-in tool, on the LOCAL STAND-IN (186; NEXT.md 9 Dec 17:55). tests/scale/stack.mjs
// calls this for POST /standin/v1/tool-return (the straight-in page asks there when no /api answers, off the live site),
// so a suite presses Save and the server's own code (api/_toolReturn.js) takes the waiting email with the server's key,
// makes the email through the one template (a Health Check's with its results PDF) and, for a shared Health Check, the
// coach's results email. Only the email provider is stood in: each email is written to the JSON file STANDIN_SENT
// (default <tmp>/clarity-standin-sent.json), never sent. Never anything hosted: the base is 127.0.0.1.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toolReturnSend } from '../../api/_toolReturn.js';
import { standInOrigin } from '../coach/tool-email-standin.mjs';

export const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

export async function toolReturnOnStandIn({ base, serviceKey, body, origin }) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return { status: 400, body: { ok: false, sent: false } };
  const rpc = async (name, args) => {
    const r = await fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, body: JSON.stringify(args) });
    if (!r.ok) { const e = new Error('rpc'); e.status = r.status; throw e; }
    return r.json();
  };
  const makePdf = async (data, savedAt) => {
    const { resultsPdf } = await import('../../api/_alignmentEmails.js');
    return resultsPdf({ data, completedAt: savedAt, clientLabel: null });
  };
  const send = async (m) => {
    const link = (String(m.html || '').match(/href="([^"]*\/(?:t\/back|coach\/tools\/saved)\/[^"]+)"/) || [])[1] || null;
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), {
      kind: 'tool_return', to: m.to, subject: m.subject, link: link ? link.replace(/&amp;/g, '&') : null, text: m.text,
      attachments: (m.attachments || []).filter((a) => a.content_type === 'application/pdf').map((a) => ({ filename: a.filename, bytes: Math.round((a.content || '').length * 0.75) })),
      at: new Date().toISOString(),
    }], null, 1));
  };
  const secret = body?.kind === 'return-used' ? body?.token : body?.view;
  return toolReturnSend({ kind: body?.kind, secret, rpc, send, origin: standInOrigin(origin), makePdf });
}

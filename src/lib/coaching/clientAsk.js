import { supabase } from '../supabase';
import { apiFetch } from '../readShare';
import { askWith } from '../agreements/asks';

// The client's and a link's asks of the agreement server (Group C; the shape is asks.js's), as askClient.js: off the
// live site a route that isn't built (501) or isn't there at all (a plain 404, as on a developer's machine or the local
// stand-in, where no /api runs) answers with the stand-in (asks.js). The live site never takes a stand-in.

/* global __CLARITY_LIVE__ */
const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__ === true;

/** Whether this build is the live site (no stand-ins, no stand-in Stripe form). */
export const isLive = () => LIVE;

/** One ask: route 'settle' | 'link', kind, body. Never throws. */
export async function clientAsk(route, kind, body = {}) {
  let token = null;
  if (route !== 'link') {
    try {
      const { data } = await supabase.auth.getSession();
      token = data?.session?.access_token || null;
    } catch {
      token = null;
    }
  }
  const answer = await askWith({ route, kind, body, token, send: apiFetch, live: LIVE });
  if (LIVE || !answer?.standIn) return answer;
  return (await localRead(route, kind, body, token)) || answer;
}

/**
 * My Account › Invoices' credit notes on the LOCAL stand-in only (Refund, told; 7 Dec): tests/scale/stack.mjs answers
 * them with the server's own code (agreement-settle.js's clientMoneyApi, read as the client), so a refund made on the
 * stand-in shows under its invoice. Anywhere else the plain stand-in answer stands; never on the live site.
 */
// B266 (cycle 26): the invoice's own PDF too, the kept file (api/_invoicePdf.js), so the client's Download is walked on
// the stand-in as it works live.
const LOCAL_READS = new Set(['settle.credit_notes', 'settle.credit_note_pdf', 'settle.invoice_pdf']);
async function localRead(route, kind, body, token) {
  const base = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : null;
  if (!LOCAL_READS.has(`${route}.${kind}`) || !token || !base || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(String(base).replace(/\/$/, ''))) return null;
  try {
    const res = await globalThis.fetch(`${String(base).replace(/\/$/, '')}/standin/v1/settle`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...body, kind }),
    });
    const answer = await res.json().catch(() => null);
    return answer?.ok === true ? { ...answer, standIn: true } : null;
  } catch {
    return null;
  }
}

/** A PDF a link's ask sent back (base64), as savePdf's stored PDF. */
export function storedPdf(answer, fallbackName) {
  const raw = globalThis.atob(String(answer?.pdf || ''));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return { storedPdf: { bytes, fileName: answer?.fileName || fallbackName } };
}

// Fathom's webhook, checked and read (Phase 6c; developers.fathom.ai/webhooks). Pure: Web Crypto only, so the same
// file runs in the fathom-webhook Edge Function (Deno) and in the unit tests (Node). Nothing here logs anything.
//
// Fathom signs each delivery the Standard Webhooks way: the headers webhook-id, webhook-timestamp (seconds) and
// webhook-signature ("v1,<base64>", several space-separated); the signed content is `${id}.${timestamp}.${rawBody}`;
// the key is the base64 after "whsec_" in the secret Fathom shows when the webhook is made; HMAC SHA-256, base64.

/** At most 5 minutes either way (the brief; Fathom's own "typically 5 minutes"). */
export const TOLERANCE_SECONDS = 5 * 60;
/** A delivery larger than this is refused before it is read (a summary with its actions is a few kilobytes). */
export const MAX_BODY_BYTES = 512 * 1024;

const enc = new TextEncoder();

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToBase64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
/** The same in constant time, whatever the lengths (a different length is simply false). */
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The signature Fathom would send for this content: "v1,<base64>". */
export async function signFathom(secret, id, timestamp, rawBody) {
  const key = String(secret || '').startsWith('whsec_') ? String(secret).slice(6) : String(secret || '');
  const cryptoKey = await crypto.subtle.importKey('raw', base64ToBytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(`${id}.${timestamp}.${rawBody}`));
  return `v1,${bytesToBase64(new Uint8Array(mac))}`;
}

/**
 * Whether a delivery is Fathom's own and fresh.
 * @param {{ secret: string, id: string|null, timestamp: string|null, signature: string|null, rawBody: string, now?: number }} d
 * @returns {Promise<{ ok: true } | { ok: false, why: 'headers'|'old'|'signature'|'secret'|'size' }>}
 */
export async function verifyFathom({ secret, id, timestamp, signature, rawBody, now = Date.now() }) {
  if (!secret || !/^whsec_[A-Za-z0-9+/=]{16,}$/.test(String(secret))) return { ok: false, why: 'secret' };
  if (!id || !timestamp || !signature || typeof rawBody !== 'string') return { ok: false, why: 'headers' };
  if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(id) || !/^\d{1,12}$/.test(timestamp)) return { ok: false, why: 'headers' };
  if (enc.encode(rawBody).length > MAX_BODY_BYTES) return { ok: false, why: 'size' };
  const age = Math.abs(Math.floor(now / 1000) - Number(timestamp));
  if (age > TOLERANCE_SECONDS) return { ok: false, why: 'old' };
  let expected;
  try { expected = await signFathom(secret, id, timestamp, rawBody); } catch { return { ok: false, why: 'secret' }; }
  const want = expected.slice(3);
  const given = String(signature).split(' ').map((s) => s.trim()).filter(Boolean)
    .filter((s) => s.startsWith('v1,')).map((s) => s.slice(3));
  return given.some((g) => same(g, want)) ? { ok: true } : { ok: false, why: 'signature' };
}

// Cut by whole characters, never inside an emoji, and without control or direction-changing characters: a lone half
// of an emoji makes the database refuse the whole delivery, and Fathom would send it again for ever (the break-it
// tester, 2 Dec). Line breaks and tabs stay.
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
const LONE_HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
export const clip = (v, max) => Array.from(String(v).replace(LONE_HALF, '').replace(CONTROLS, '')).slice(0, max).join('');
const text = (v, max) => (typeof v === 'string' ? clip(v, max) : '');
const mail = (v) => (typeof v === 'string' && /^[^@\s]{1,64}@[^@\s]{1,255}$/.test(v.trim()) ? v.trim().toLowerCase() : null);
const when = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/**
 * The parts of Fathom's meeting the portal keeps, tidied and bounded. Never the transcript or the CRM matches.
 * @returns {null | { recordingId: number, title: string, startsAt: string|null, endsAt: string|null, recorderEmail: string|null,
 *   invitees: { email: string, name: string, external: boolean }[], summary: string, actions: { text: string, assigneeEmail: string|null }[], shareUrl: string|null }}
 */
export function readMeeting(body) {
  if (!body || typeof body !== 'object') return null;
  // A whole number, or its digits as words: never true, [9], "0x1f" or "1e3" (the break-it tester).
  const raw = body.recording_id;
  const id = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const invitees = (Array.isArray(body.calendar_invitees) ? body.calendar_invitees : []).slice(0, 50)
    .map((i) => ({ email: mail(i?.email), name: text(i?.name, 120), external: i?.is_external === true }))
    .filter((i) => i.email);
  const actions = (Array.isArray(body.action_items) ? body.action_items : []).slice(0, 40)
    .map((a) => ({ text: text(a?.description, 500).trim(), assigneeEmail: mail(a?.assignee?.email) }))
    .filter((a) => a.text);
  return {
    recordingId: id,
    title: text(body.meeting_title || body.title, 200),
    startsAt: when(body.recording_start_time) || when(body.scheduled_start_time),
    endsAt: when(body.recording_end_time) || when(body.scheduled_end_time),
    recorderEmail: mail(body.recorded_by?.email),
    invitees,
    summary: text(body.default_summary?.markdown_formatted, 20000),
    actions,
    shareUrl: typeof body.share_url === 'string' && /^https:\/\/fathom\.video\//.test(body.share_url) ? body.share_url.slice(0, 300) : null,
  };
}

/**
 * Fathom's markdown summary as plain sentences for the draft: bold, links and list marks taken out, one line each.
 * Fathom's own headings ("Key Takeaways", "Next Steps", a line in bold alone) are dropped, so none reads as a stray
 * line in the client's summary (the UI tester, 2 Dec).
 */
export function plainSummary(markdown) {
  const out = String(markdown || '')
    .split('\n')
    .filter((l) => !/^\s*#{1,6}\s/.test(l) && !/^\s*(\*\*|__)[^*_]+(\*\*|__):?\s*$/.test(l))
    .map((l) => l.replace(/^#{1,6}\s*/, '').replace(/^\s*[-*+]\s+/, '').replace(/^\s*\d+[.)]\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/\[(.+?)\]\((?:[^)]+)\)/g, '$1').trim())
    .filter((l) => l && !/^summary$/i.test(l))
    .join('\n');
  return clip(out, 12000);
}

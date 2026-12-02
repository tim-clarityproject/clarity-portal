// Fathom's "New meeting content ready", received (Phase 6c). Standard Request in, Response out, so the same handler runs
// in the fathom-webhook Edge Function (Deno) and in the stand-in's fake delivery (Node). It never logs the meeting.
//
//   1. Only POST, and at most MAX_BODY_BYTES.
//   2. Fathom's signature must check out and be at most 5 minutes old (verifyFathom), or 401: nothing is read.
//   3. The meeting is read and bounded (readMeeting; never the transcript), its summary made plain sentences.
//   4. takeMeeting(webhookId, meeting) hands it to the database (080's fathom_take: stored once by its webhook id and
//      recording id, then matched to a session). A database that didn't answer gives 500, so Fathom sends it again;
//      the same delivery twice is "duplicate", answered 200, so it stops.
import { MAX_BODY_BYTES, plainSummary, readMeeting, verifyFathom } from './fathom.js';

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/**
 * @param {Request} req
 * @param {{ secret: string, takeMeeting: (webhookId: string, meeting: object) => Promise<{ status: string }>, now?: number }} o
 */
export async function handleFathom(req, { secret, takeMeeting, now = Date.now() }) {
  if (req.method !== 'POST') return reply(405, { ok: false });
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) return reply(413, { ok: false });
  const rawBody = await req.text();
  const checked = await verifyFathom({
    secret,
    id: req.headers.get('webhook-id'),
    timestamp: req.headers.get('webhook-timestamp'),
    signature: req.headers.get('webhook-signature'),
    rawBody,
    now,
  });
  if (!checked.ok) return reply(checked.why === 'size' ? 413 : checked.why === 'secret' ? 500 : 401, { ok: false });
  let body;
  try { body = JSON.parse(rawBody); } catch { return reply(400, { ok: false }); }
  const meeting = readMeeting(body);
  // Not a meeting the portal can use (no recording id): taken, so Fathom stops sending it.
  if (!meeting) return reply(200, { ok: true, status: 'ignored' });
  meeting.summary = plainSummary(meeting.summary);
  try {
    const taken = await takeMeeting(req.headers.get('webhook-id'), meeting);
    return reply(200, { ok: true, status: taken?.status || 'taken' });
  } catch {
    return reply(500, { ok: false });
  }
}

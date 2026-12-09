import { supabase } from '../supabase.js';
import { isOnline } from '../connection.js';
import { isOffline } from '../friendlyError.js';
import { isNotThere } from '../coachingRules.js';
import { apiFetch } from '../readShare.js';
import { isSignatureImage, nameOk, newestUsable, signError, tidyAgreements } from './agreementRules.js';

export * from './agreementRules.js';

// The client's agreements, signing and invoices (Phase 6b run 1, mock-up M13), through migration
// 061's own functions only, as the signed-in person, so the database decides what is read and done:
//   my_agreements()            their own agreements, every version sent or signed; a funded client's
//                              without any amount (terms and clauses cut by the database)
//   my_invoices()              their own invoices, only where they settle them themselves
//   agreement_fingerprint(v)   the document's fingerprint, read when the signing screen opens
//   sign_agreement(v, name, signature, fingerprint)
//                              signs once: theirs, sent, coach-signed, newest, unchanged since read;
//                              asked through the server (/api/agreement-sign, as the person), which
//                              then makes the signed PDF with both signatures and keeps it (064)
//   agreement_signed_pdf(v)    the signed PDF as it was kept (064); /api/agreement-pdf makes and
//                              keeps it first when it wasn't (signed before 064, or its making failed)
//   public.signatures          their own rows only (select and insert): the newest drawn one is the
//                              saved signature
// No table of agreements or invoices is ever read directly.
//
// Quiet until 061 has run: a function or table the database doesn't have reads as nothing there,
// is asked for once per visit (this module remembers it until the portal is next opened, with
// nothing kept on the device), and nothing is said.

let missing = false; // 061 isn't on the database: asked once per visit
const notThere = (res) => isNotThere(res?.error) || res?.status === 404;

const EMPTY = Object.freeze({ ready: false, agreements: [], invoices: [] });

/**
 * Everything My coaching, Home's row and Billing need. Throws only when the database didn't
 * answer (the page then keeps the device's copy); before 061 it is empty.
 */
export async function loadAgreements(userId) {
  if (!userId || missing) return { ...EMPTY };
  const [agreements, invoices] = await Promise.all([supabase.rpc('my_agreements'), supabase.rpc('my_invoices')]);
  if (notThere(agreements) || notThere(invoices)) { missing = true; return { ...EMPTY }; }
  if (agreements.error) throw agreements.error;
  if (invoices.error) throw invoices.error;
  return tidyAgreements({ ready: true, agreements: agreements.data, invoices: invoices.data });
}

/**
 * The signing screen's own read: the version and its fingerprint, read together so the
 * fingerprint signed with is the one of what was shown (061 refuses a changed document).
 * @returns {Promise<{ ready: boolean, agreements: object[], invoices: object[], fingerprint: string|null }>}
 */
export async function loadSigning(userId, versionId) {
  const all = await loadAgreements(userId);
  if (!all.ready || !all.agreements.some((v) => v.id === versionId)) return { ...all, fingerprint: null };
  const print = await supabase.rpc('agreement_fingerprint', { p_version: versionId });
  if (print.error && !notThere(print)) throw print.error;
  return { ...all, fingerprint: typeof print.data === 'string' ? print.data : null };
}

// ---------------------------------------------------------------- signatures (one's own)

const SIG_COLUMNS = 'id,kind,image,typed_name,created_at';

/**
 * The saved signature: the newest drawn one, or null (also before 061, or with no connection). `typedToo` (the coach's
 * own Sign and send; cycle 24, DocuSign's Adopt your signature): a signature typed to sign an agreement is adopted too,
 * so the next agreement signs from its check in one press, as one drawn already did (M28 version 6).
 */
export async function loadSavedSignature(userId, { typedToo = false } = {}) {
  if (!userId || missing) return null;
  const res = await supabase.from('signatures').select(SIG_COLUMNS).eq('user_id', userId).in('kind', typedToo ? ['drawn', 'typed'] : ['drawn'])
    .order('created_at', { ascending: false }).limit(5);
  if (res.error) {
    if (notThere(res)) return null;
    throw res.error;
  }
  return newestUsable(res.data || [], { typedToo });
}

/** The person's signatures made at or before `at` (newest first), for a signed PDF's signing record. */
export async function loadSignaturesBefore(userId, at) {
  if (!userId || !at) return [];
  const res = await supabase.from('signatures').select(SIG_COLUMNS).eq('user_id', userId).lte('created_at', at)
    .order('created_at', { ascending: false }).limit(5);
  if (res.error) {
    if (notThere(res)) return [];
    throw res.error;
  }
  return res.data || [];
}

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';

/** Keeps a drawn signature as the saved one (My signature, and "Use this signature"). */
export async function saveDrawnSignature(userId, image) {
  if (!isSignatureImage(image)) throw new Error('Draw your signature to carry on.');
  const res = await supabase.from('signatures').insert({ user_id: userId, kind: 'drawn', image }).select(SIG_COLUMNS).single();
  if (res.error) {
    const e = new Error(SAVE_PROBLEM);
    e.offline = isOffline(res.error);
    throw e;
  }
  return res.data;
}

/**
 * Signs a version. Signing needs a connection: offline it says so and nothing is lost on the
 * screen. The signature it signs with is added just before (a copy of the saved drawing, a new
 * drawing, or the typed name), so the signed PDF can always find it by its time.
 * @param {{ userId: string, versionId: string, name: string, fingerprint: string|null,
 *   signature: { kind: 'drawn', image: string } | { kind: 'typed' } }} p
 * @returns {Promise<{ ok: true, signedAt: string, fingerprint: string, version: number, signature: object }
 *   | { ok: false, kind: string, lines: string[] }>}
 */
export async function signAgreement({ userId, versionId, name, fingerprint, signature }) {
  if (!isOnline()) return { ok: false, ...signError(null, { online: false }) };
  const fullName = String(name || '').trim();
  if (!nameOk(fullName)) return { ok: false, kind: 'refused', lines: ['Type your full name to sign.'] };
  const row = signature?.kind === 'typed'
    ? { user_id: userId, kind: 'typed', typed_name: fullName }
    : { user_id: userId, kind: 'drawn', image: signature?.image };
  if (row.kind === 'drawn' && !isSignatureImage(row.image)) return { ok: false, kind: 'refused', lines: ['Use your signature to sign.'] };
  try {
    const added = await supabase.from('signatures').insert(row).select(SIG_COLUMNS).single();
    if (added.error) return { ok: false, ...signError(added.error, { online: !isOffline(added.error) }) };
    const res = await signThroughServer({ versionId, name: fullName, signatureId: added.data.id, fingerprint });
    if (res.error) return { ok: false, ...signError(res.error, { online: !isOffline(res.error) }) };
    const d = res.data || {};
    return { ok: true, signedAt: d.signed_at || new Date().toISOString(), fingerprint: d.fingerprint || fingerprint, version: d.version, signature: added.data };
  } catch (error) {
    return { ok: false, ...signError(error, { online: !isOffline(error) }) };
  }
}

// ---------------------------------------------------------------- the signed PDF (follow-up 5, 064)

async function signedInToken() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || '';
}

/** A server answer as JSON, or null when nothing that is the server's own answered (no server on a developer's machine). */
async function serverAnswer(path, body) {
  const token = await signedInToken();
  if (!token) return { status: 401, body: { ok: false, code: '42501', message: 'Sign in again to carry on.' } };
  const res = await apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = /application\/json/i.test(res.headers.get('content-type') || '') ? await res.json().catch(() => null) : null;
  if (!json || typeof json !== 'object' || typeof json.ok !== 'boolean') return res.status === 404 || !json ? null : { status: res.status, body: {} };
  return { status: res.status, body: json };
}

/**
 * Signs through the server (/api/agreement-sign), which signs as the person and then makes and
 * keeps the signed PDF. Resolves as supabase.rpc does ({ data } or { error: { code, message } }).
 * Where no server answers at all (a developer's machine), it signs with 065's sign_agreement_v2 itself (never 061's
 * sign_agreement, which skips 065's checks: the break-it tester, run 3, finding 3), and the first download makes the PDF.
 */
async function signThroughServer({ versionId, name, signatureId, fingerprint }) {
  const answer = await serverAnswer('/api/agreement-sign', { versionId, name, signatureId, fingerprint });
  if (!answer) {
    return supabase.rpc('sign_agreement_v2', { p_version: versionId, p_name: name, p_signature: signatureId, p_fingerprint: fingerprint, p_start_now: false, p_choice: null });
  }
  if (answer.body.ok) return { data: { signed_at: answer.body.signed_at, fingerprint: answer.body.fingerprint, version: answer.body.version } };
  return { error: { code: answer.body.code || (answer.status >= 500 ? '' : String(answer.status)), message: answer.body.message || '' } };
}

const fromBase64 = (b64) => {
  const raw = globalThis.atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

/** The file's name when the database's is missing: "Coaching agreement, version 2.pdf". */
const fallbackName = (version) => `Coaching agreement${version?.version ? `, version ${version.version}` : ''}.pdf`;

/**
 * A signed version's PDF as it was kept at signing (064): read straight from the database when it
 * is kept, or from the server (/api/agreement-pdf), which makes and keeps it first when it isn't.
 * For the version's client, or its coach with the 6-digit code. Throws when it can't be had now.
 * @param {{ id: string, version?: number }} version
 * @returns {Promise<{ bytes: Uint8Array, fileName: string }>}
 */
export async function loadSignedPdf(version) {
  const versionId = version?.id;
  if (!versionId) throw new Error('No agreement.');
  const kept = await supabase.rpc('agreement_signed_pdf', { p_version: versionId });
  if (kept.error) throw kept.error;
  if (kept.data?.made && typeof kept.data.pdf === 'string') {
    return { bytes: fromBase64(kept.data.pdf), fileName: kept.data.file_name || fallbackName(version) };
  }
  if (!kept.data?.ok) throw new Error('This agreement isn’t signed yet.');
  const answer = await serverAnswer('/api/agreement-pdf', { versionId });
  if (!answer || !answer.body.ok || typeof answer.body.pdf !== 'string') {
    const e = new Error(answer?.body?.message || 'The signed PDF isn’t ready.');
    if (!answer) e.offline = !isOnline();
    throw e;
  }
  return { bytes: fromBase64(answer.body.pdf), fileName: answer.body.fileName || fallbackName(version) };
}

// ---------------------------------------------------------------- Phase 6b run 3 (065): Group C

/**
 * The client's agreement page records its first open, for the coach's Sent, Opened, Signed, Settled (065's
 * agreement_mark_opened). Quiet whatever happens, and never shown to the client (agreements rule 6).
 */
export async function markOpened(versionId) {
  if (!versionId || missing) return;
  try { await supabase.rpc('agreement_mark_opened', { p_version: versionId }); } catch { /* quiet */ }
}

/**
 * Asks for a change to one clause (061's ask_agreement_change). Signing then waits until the coach sends a new version
 * (065's sign_agreement_v2 refuses meanwhile). Needs a connection.
 * @returns {Promise<{ ok: true } | { ok: false, message: string }>}
 */
export async function askForChange({ versionId, clauseKey, words }) {
  if (!isOnline()) return { ok: false, message: 'That didn’t send, because you’re offline. Try again when you’re back online.' };
  const res = await supabase.rpc('ask_agreement_change', { p_version: versionId, p_clause: clauseKey || 'general', p_words: String(words || '').trim() });
  if (res.error) {
    if (res.error.code === '22023' || res.error.code === 'CC409' || res.error.code === '42501') return { ok: false, message: res.error.message };
    return { ok: false, message: SIGN_PROBLEM_V2 };
  }
  return { ok: true, id: res.data };
}

const SIGN_PROBLEM_V2 = 'That didn’t send. Check your connection and try again.';

/**
 * Signs a version with 065's sign_agreement_v2: the start-now tick (self-funded only) and the way of settling where the
 * client chooses. The signature is added first (drawn or typed), then the server signs as the person and keeps the PDF
 * (/api/agreement-sign, Group E's, which takes startNow and choice); where no server answers (a developer's machine, the
 * local stand-in) it signs with sign_agreement_v2 itself, and the first download makes the PDF.
 * The two signing choices (086) go with it: healthConsent and noRecording, each false unless ticked.
 * @param {{ userId: string, versionId: string, name: string, fingerprint: string|null, startNow?: boolean, healthConsent?: boolean, noRecording?: boolean,
 *   choice?: 'upfront'|'plan'|null, signature: { kind: 'drawn', image: string } | { kind: 'typed' } }} p
 */
export async function signAgreementV2({ userId, versionId, name, fingerprint, startNow = false, choice = null, healthConsent = false, noRecording = false, signature }) {
  if (!isOnline()) return { ok: false, ...signError(null, { online: false }) };
  const fullName = String(name || '').trim();
  if (!nameOk(fullName)) return { ok: false, kind: 'refused', lines: ['Type your full name to sign.'] };
  const row = signature?.kind === 'typed'
    ? { user_id: userId, kind: 'typed', typed_name: fullName }
    : { user_id: userId, kind: 'drawn', image: signature?.image };
  if (row.kind === 'drawn' && !isSignatureImage(row.image)) return { ok: false, kind: 'refused', lines: ['Draw or type your signature.'] };
  try {
    const added = await supabase.from('signatures').insert(row).select(SIG_COLUMNS).single();
    if (added.error) return { ok: false, ...signError(added.error, { online: !isOffline(added.error) }) };
    const body = { versionId, name: fullName, signatureId: added.data.id, fingerprint, startNow: Boolean(startNow), choice: choice || null,
      healthConsent: healthConsent === true, noRecording: noRecording === true };
    const answer = await serverAnswer('/api/agreement-sign', body);
    let res;
    if (!answer) {
      res = await supabase.rpc('sign_agreement_v2', {
        p_version: versionId, p_name: fullName, p_signature: added.data.id, p_fingerprint: fingerprint, p_start_now: Boolean(startNow), p_choice: choice || null,
        p_health_consent: healthConsent === true, p_no_recording: noRecording === true,
      });
    } else if (answer.body.ok) {
      res = { data: answer.body };
    } else {
      res = { error: { code: answer.body.code || (answer.status >= 500 ? '' : String(answer.status)), message: answer.body.message || '' } };
    }
    if (res.error) return { ok: false, ...signError(res.error, { online: !isOffline(res.error) }) };
    const d = res.data || {};
    return {
      ok: true, signedAt: d.signed_at || new Date().toISOString(), fingerprint: d.fingerprint || fingerprint, version: d.version,
      startNow: d.start_now === true || (d.start_now == null && Boolean(startNow) && d.amends !== true), settleChoice: d.settle_choice ?? choice ?? null, amends: d.amends === true, signature: added.data,
    };
  } catch (error) {
    return { ok: false, ...signError(error, { online: !isOffline(error) }) };
  }
}

/** The client's blocks of hours (065's my_hours): [] before 065 or with none. Throws when the database didn't answer. */
export async function loadHours(userId) {
  if (!userId) return [];
  const res = await supabase.rpc('my_hours');
  if (res.error) {
    if (notThere(res)) return [];
    throw res.error;
  }
  return Array.isArray(res.data) ? res.data : [];
}

/** Their own portal level rows (061's portal_subscriptions, own rows only): [] before 061. */
export async function loadSubscriptions(userId) {
  if (!userId) return [];
  const res = await supabase.from('portal_subscriptions').select('level,source,status,current_period_end,created_at').eq('user_id', userId);
  if (res.error) {
    if (notThere(res)) return [];
    throw res.error;
  }
  return res.data || [];
}

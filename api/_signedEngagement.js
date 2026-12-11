// B492 (cycle 37; NEXT.md 10 Dec 18:22 answer 5): after a client signs a package agreement, the engagement follows what
// was signed, and the drafts the agreement now bills are redrafted (src/lib/agreements/signedEngagement.js holds the
// rules). Called with the server's own client by both signing routes (api/_routes/agreement-sign.js, the client in the
// portal; api/_routes/one-click.js, signing by link) and by the local stand-in after its own sign_agreement_v2 and
// link_sign (tests/scale/stack.mjs), so every path does the same. A courtesy after signing: the signing stands whatever
// happens here, and a second run changes nothing (it keys on the version followed). Sent invoices are never touched.
import { dayIn } from '../src/lib/time/index.js';
import { parseDbTimestamp } from '../src/lib/dateFormatter.js';
import { engagementFor } from '../src/lib/agreements/fromEngagement.js';
import { draftsToRedraft, engagementFromSigned, heldBeforeOf } from '../src/lib/agreements/signedEngagement.js';

/** A missing column (a database before 200): PostgREST's PGRST204 or Postgres's 42703. */
const missingColumn = (error) => ['PGRST204', '42703'].includes(String(error?.code || '')) || /follows_|held_before/.test(String(error?.message || ''));

/**
 * Follows the signed version `versionId`: { followed: true, engagementId, redrafted: [ids] } or { followed: false, why }.
 * `stripe`: the Stripe adapter (deleteDraft) when this deployment may use Stripe; without it a redrafted draft's Stripe
 * draft is left (a Stripe draft is never sent or seen by the client) and only the portal's row goes.
 */
export async function followSigned(server, versionId, { stripe = null } = {}) {
  if (!server || !versionId) return { followed: false, why: 'nothing' };
  const { data: v } = await server.from('agreement_versions').select('id, agreement_id, coach_id, status, terms, settle_choice, client_signed_at').eq('id', versionId).maybeSingle();
  if (!v || v.status !== 'signed') return { followed: false, why: 'not_signed' };
  const { data: a } = await server.from('agreements').select('id, kind, profile_id, engagement_id, coach_id').eq('id', v.agreement_id).maybeSingle();
  if (!a || a.kind !== 'coaching' || !a.profile_id) return { followed: false, why: 'not_a_client' };
  // The engagement it was made from (104), else the client's newest one still running.
  let e = null;
  if (a.engagement_id) e = (await server.from('engagements').select('*').eq('id', a.engagement_id).maybeSingle()).data || null;
  if (!e || e.status === 'ended') {
    const { data: rows } = await server.from('engagements').select('*').eq('profile_id', a.profile_id).eq('coach_id', a.coach_id);
    e = engagementFor(rows || [], a.profile_id);
  }
  if (!e) return { followed: false, why: 'no_engagement' };
  if (e.follows_version_id === v.id) return { followed: false, why: 'already', engagementId: e.id };
  const { data: profile } = await server.from('client_profiles').select('time_zone').eq('id', a.profile_id).maybeSingle();
  const zone = profile?.time_zone || 'Europe/London';
  const signedAt = parseDbTimestamp(v.client_signed_at) || new Date();
  const signedDay = dayIn(zone, signedAt);
  const made = engagementFromSigned({ terms: v.terms, choice: v.settle_choice, signedDay, engagement: e });
  if (!made) return { followed: false, why: 'not_a_package', engagementId: e.id };

  const stamp = { follows_version_id: v.id, follows_signed_at: signedAt.toISOString() };
  const at = new Date().toISOString();
  // Cycle 38 (202): the price its sessions were held at, so those held before the agreement's start are still drafted at it.
  const held = heldBeforeOf(e);
  let up = await server.from('engagements').update({ ...made.row, ...stamp, ...(held ? { held_before: held } : {}), updated_at: at }).eq('id', e.id).select('id');
  // Before 202 it follows without the price held at; before 200 the engagement still follows, it just can't say so yet.
  if (up.error && missingColumn(up.error) && held) up = await server.from('engagements').update({ ...made.row, ...stamp, updated_at: at }).eq('id', e.id).select('id');
  if (up.error && missingColumn(up.error)) up = await server.from('engagements').update({ ...made.row, updated_at: at }).eq('id', e.id).select('id');
  if (up.error) return { followed: false, why: 'db', engagementId: e.id };
  // Linked from now on, so the agreement and the engagement are one piece of coaching (104).
  if (!a.engagement_id) await server.from('agreements').update({ engagement_id: e.id }).eq('id', a.id).is('engagement_id', null);

  // The drafts made from it before the signing that the agreement now bills.
  const { data: drafts } = await server.from('invoices').select('id, status, engagement_id, agreement_id, created_at, stripe_invoice_id').eq('engagement_id', e.id).eq('status', 'draft');
  const ids = (drafts || []).map((d) => d.id);
  const { data: sources } = ids.length ? await server.from('invoice_sources').select('invoice_id, session_id, released_at').in('invoice_id', ids) : { data: [] };
  const sessionIds = [...new Set((sources || []).map((x) => x.session_id).filter(Boolean))];
  const { data: sessions } = sessionIds.length ? await server.from('coach_sessions').select('id, starts_at').in('id', sessionIds) : { data: [] };
  const redraft = draftsToRedraft({ invoices: drafts || [], sources: sources || [], sessions: sessions || [], engagementId: e.id, signedAt, startsOn: made.row.starts_on, zone });
  const gone = [];
  for (const id of redraft) {
    const inv = (drafts || []).find((d) => d.id === id);
    try {
      if (inv?.stripe_invoice_id && stripe?.deleteDraft) await stripe.deleteDraft(inv.stripe_invoice_id);
    } catch { /* a Stripe draft already gone, or Stripe not answering: the portal's row still goes */ }
    await server.from('invoice_sources').delete().eq('invoice_id', id);
    await server.from('invoice_reminders').delete().eq('invoice_id', id);
    const del = await server.from('invoices').delete().eq('id', id).eq('status', 'draft').select('id');
    if (!del.error && del.data?.length) gone.push(id);
  }
  return { followed: true, engagementId: e.id, redrafted: gone };
}

import { supabase } from '../supabase';
import { apiFetch } from '../readShare';
import { isNotThere } from '../coachingRules.js';
import { LEVEL_CACHE, PLAN_WORDS, levelFrom, planAnswerWords } from '../levels';
import { useCachedLoad } from '../pageCache';

// The page side of Your plan (paid-plans-and-legal.md, Part 1): the level someone is on (085's my_portal_level, the
// device's copy first), and the two asks of /api/plan (api/_routes/plan.js): Choose this plan (Stripe Checkout) and
// Manage my plan (Stripe's customer portal). Each answer is { ok: true, url } or { ok: false, message } in calm words.

/** 085's answer, or null before 085 runs (then nothing is locked: levelFrom's `known` is false). */
export async function loadLevel() {
  const res = await supabase.rpc('my_portal_level');
  if (res.error) {
    if (isNotThere(res.error) || res.status === 404) return null;
    throw res.error;
  }
  return res.data || null;
}

/** The signed-in person's level: { known, level, source, coached, seat, own, reload }. */
export function usePortalLevel(userId) {
  const got = useCachedLoad({ userId, name: LEVEL_CACHE, load: loadLevel });
  return { ...levelFrom(got.data), loading: got.loading && got.data == null, error: got.error || null, reload: got.reload };
}

/**
 * B51: when this person's own running plan was first paid for (061's portal_subscriptions.first_invested_at, their own
 * rows only by "Own level"), for "Full refund until …". Null when there's none, or before the first payment lands.
 */
export async function loadFirstPaid(userId) {
  if (!userId) return null;
  const res = await supabase.from('portal_subscriptions').select('first_invested_at,status,source,created_at')
    .eq('user_id', userId).eq('source', 'self').order('created_at', { ascending: false }).limit(1);
  if (res.error) {
    if (isNotThere(res.error) || res.status === 404) return null;
    throw res.error;
  }
  const row = Array.isArray(res.data) ? res.data[0] : null;
  return row && row.status === 'active' ? row.first_invested_at || null : null;
}

/** One ask: 'checkout' with { level, interval }, or 'manage'. Never throws. */
export async function askPlan(kind, body = {}, lv = null) {
  let token = null;
  try {
    const { data } = await supabase.auth.getSession();
    token = data?.session?.access_token || null;
  } catch {
    token = null;
  }
  if (!token) return { ok: false, message: 'Sign in again to carry on.' };
  try {
    const res = await apiFetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ kind, ...body }) });
    const answer = await res.json().catch(() => null);
    if (res.ok && answer?.ok === true && /^https:\/\//.test(String(answer.url || ''))) return { ok: true, url: answer.url };
    return { ok: false, message: planAnswerWords(res.status, answer, lv, kind), reason: answer?.reason || null };
  } catch {
    return { ok: false, message: PLAN_WORDS.notReached };
  }
}

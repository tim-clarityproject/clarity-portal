import { supabase } from '../supabase';
import { claimOutsideWork as claimWith } from './claimRules.js';

// Work done without an account moves into the account made with the same,
// confirmed email, once per sign-in per tab (guest_claim, 035; and
// alignment_claim, 044): see claimRules.js.

/** Resolves { guest, healthChecks }: how many moved in. */
export function claimOutsideWork(userId) {
  return claimWith(userId, { rpc: (name) => supabase.rpc(name) });
}

/** Where the claim's next steps were filed (B166, 150): { count, first_day } or null (also before 150 runs). */
export async function claimStepsFiled() {
  try {
    const { data, error } = await supabase.rpc('guest_claim_steps_filed');
    return error || !data || typeof data !== 'object' ? null : data;
  } catch {
    return null;
  }
}

/**
 * Work saved from a coach's standing tool link (175's tool_link_claim) moves into the account with the same confirmed
 * email, once per sign-in per tab. Resolves how many moved (0 when none, or before 175 has run).
 */
export async function claimToolLinkSaves(userId, storage = globalThis.sessionStorage) {
  const key = `clarity-tool-link-claim:${userId}`;
  try { if (!userId || storage?.getItem(key)) return 0; } catch { /* ask anyway */ }
  try {
    const { data, error } = await supabase.rpc('tool_link_claim');
    if (error) return 0;
    try { storage?.setItem(key, '1'); } catch { /* nothing to remember */ }
    return Number.isInteger(data) ? data : 0;
  } catch {
    return 0;
  }
}

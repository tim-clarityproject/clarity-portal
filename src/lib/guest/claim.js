import { supabase } from '../supabase';
import { claimOutsideWork as claimWith, claimToolLinkSaves as claimSavesWith } from './claimRules.js';
import { zoneInStep } from '../zoneInStep';

// Work done without an account moves into the account made with the same,
// confirmed email, once per sign-in per tab (guest_claim, 035; and
// alignment_claim, 044): see claimRules.js.

/** Resolves { guest, healthChecks }: how many moved in. */
export function claimOutsideWork(userId) {
  return claimWith(userId, { rpc: (name) => supabase.rpc(name), first: zoneInStep });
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
export function claimToolLinkSaves(userId, storage = globalThis.sessionStorage) {
  return claimSavesWith(userId, { rpc: (name) => supabase.rpc(name), storage, first: zoneInStep });
}

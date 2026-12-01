// The search's meaning, kept private (client-search.md, item 6; migration 077). Words become 384 numbers only inside
// Supabase, by its own built-in model (gte-small) in the search-embed Edge Function: nothing is sent to an outside AI
// company. The numbers for each of the person's things are kept in their own search_vectors rows (never the words),
// made again only when the words change, and compared here on the device. Until the function is deployed (or offline),
// the search is words only, with the tools' own meaning words: nothing breaks and nothing is said.
import { supabase } from '../supabase';

const BATCH = 32;
const MAX_NEW_PER_OPEN = 160;
const MAX_CHARS = 1500;

export { closeness, MEANING_MIN } from './closeness.js';

let unavailable = false; // this visit: the function isn't there (404) or refused
const queryCache = new Map();
// The person's kept numbers and each text's fingerprint, read once a visit (the functionality tester: every open and
// every key pressed in a client's history read them all again).
const kept = new Map(); // ownerId -> Map(item_key -> { words_hash, embedding })
const hashes = new Map(); // text -> fingerprint
const misses = new Set(); // owner|key read and not kept: made now, never asked for again this visit

/** A short fingerprint of the words a thing's numbers were made from. */
export async function wordsHash(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What is turned into numbers for a thing: its title and words, cut to the model's length. */
export const meaningText = (item) => `${item.title || ''}. ${item.words || ''}`.replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);

/** The numbers for some texts, from the search-embed Edge Function, or null when it can't be asked. */
export async function embed(texts) {
  if (unavailable || !texts.length) return null;
  try {
    const { data: s } = await supabase.auth.getSession();
    const token = s?.session?.access_token;
    if (!token) return null;
    const origin = new URL(supabase.supabaseUrl).origin;
    const r = await fetch(`${origin}/functions/v1/search-embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ texts }),
    });
    if (r.status === 404 || r.status === 401 || r.status === 403) { unavailable = true; return null; }
    if (!r.ok) return null;
    const answer = await r.json();
    return Array.isArray(answer?.vectors) ? answer.vectors : null;
  } catch {
    return null;
  }
}

/** The numbers for a search, kept for the visit. */
export async function queryMeaning(q) {
  const key = String(q || '').trim().toLowerCase();
  if (!key || unavailable) return null;
  if (queryCache.has(key)) return queryCache.get(key);
  const made = await embed([key]);
  const v = made?.[0]?.length === 384 ? made[0] : null;
  if (queryCache.size > 30) queryCache.clear();
  queryCache.set(key, v);
  return v;
}

/**
 * The numbers for the person's things: the ones kept (read from their own rows), and any whose words changed made now
 * (at most 160 an open, in batches of 32) and kept. Returns a Map of item key to numbers; empty when the model can't
 * be asked.
 */
export async function itemMeanings(items, { ownerId } = {}) {
  const out = new Map();
  if (!ownerId || !items.length) return out;
  const needed = [];
  // Only what people wrote or were sent (tools and actions have their own meaning words), newest first, so the most
  // recent are made first when there are more than an open makes.
  const wanted = items.filter((i) => i.kind !== 'tool' && i.kind !== 'action' && String(i.words || '').trim())
    .sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')));
  // Only the rows of what is searched now, a few hundred keys a request (never every row at once: a hosted read stops
  // at 1,000, and each row is about 4.7 KB).
  let byKey = kept.get(ownerId);
  if (!byKey) { byKey = new Map(); kept.set(ownerId, byKey); }
  const wantedKeys = [...new Set(wanted.map((i) => i.key).filter((k) => /^[a-z_]+:[A-Za-z0-9:_.-]+$/.test(k) && k.length <= 200))];
  const unread = wantedKeys.filter((k) => !byKey.has(k) && !misses.has(`${ownerId}|${k}`));
  for (let i = 0; i < unread.length; i += 150) {
    const part = unread.slice(i, i + 150);
    const { data: rows, error } = await supabase.from('search_vectors').select('item_key, words_hash, embedding').in('item_key', part);
    if (error) return out; // before 077, or without the coach's code
    for (const r of rows || []) byKey.set(r.item_key, r);
    for (const k of part) if (!byKey.has(k)) misses.add(`${ownerId}|${k}`);
  }
  const once = new Set();
  for (const item of wanted) {
    if (once.has(item.key)) continue;
    once.add(item.key);
    if (!/^[a-z_]+:[A-Za-z0-9:_.-]+$/.test(item.key) || item.key.length > 200) continue;
    const text = meaningText(item);
    if (!text) continue;
    // The fingerprint is the person's own (their id with the words), so it never says the same of two people's words.
    const salted = `${ownerId}:${text}`;
    let hash = hashes.get(salted);
    if (!hash) { hash = await wordsHash(salted); if (hashes.size > 20000) hashes.clear(); hashes.set(salted, hash); }
    const k = byKey.get(item.key);
    if (k && k.words_hash === hash && Array.isArray(k.embedding)) out.set(item.key, k.embedding);
    else needed.push({ item, text, hash });
  }
  for (let i = 0; i < Math.min(needed.length, MAX_NEW_PER_OPEN); i += BATCH) {
    const part = needed.slice(i, i + BATCH);
    const vectors = await embed(part.map((p) => p.text));
    if (!vectors) break;
    const rows = [];
    part.forEach((p, n) => {
      const v = vectors[n];
      if (Array.isArray(v) && v.length === 384) { out.set(p.item.key, v); rows.push({ item_key: p.item.key, words_hash: p.hash, embedding: v }); byKey.set(p.item.key, { words_hash: p.hash, embedding: v }); }
    });
    if (rows.length) await supabase.from('search_vectors').upsert(rows, { onConflict: 'owner,item_key' }).then(() => {}, () => {});
  }
  return out;
}

/**
 * Forgets the numbers of things that are gone (a deleted entry, note or client), once a visit, and only after a complete
 * read: a client's own keys, or a coach's (`coach_…`), whichever this search holds (the break-it tester: nothing was
 * ever removed, and a deleted private note's numbers stayed).
 */
const pruned = new Set();
export async function pruneMeanings(ownerId, keep, { coach = false } = {}) {
  const mark = `${ownerId}|${coach ? 'coach' : 'own'}`;
  if (!ownerId || pruned.has(mark) || !(keep instanceof Set)) return 0;
  pruned.add(mark);
  const keys = [];
  for (let from = 0; from < 6000; from += 1000) {
    const { data, error } = await supabase.from('search_vectors').select('item_key').order('item_key').range(from, from + 999);
    if (error) return 0;
    keys.push(...(data || []).map((r) => r.item_key));
    if (!data || data.length < 1000) break;
  }
  const stale = keys.filter((k) => (coach ? k.startsWith('coach_') : !k.startsWith('coach_')) && !keep.has(k));
  for (let i = 0; i < stale.length; i += 150) {
    await supabase.from('search_vectors').delete().in('item_key', stale.slice(i, i + 150)).then(() => {}, () => {});
  }
  for (const k of stale) kept.get(ownerId)?.delete(k);
  return stale.length;
}

/** For tests: forget that the function wasn't there. */
export const resetMeaning = () => { unavailable = false; queryCache.clear(); kept.clear(); hashes.clear(); misses.clear(); pruned.clear(); };

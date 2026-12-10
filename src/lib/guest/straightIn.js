// Tools open straight in from one link (NEXT.md 9 Dec 17:55, Tim's Need; migration 175). The rules with no Supabase
// in them, so the unit tests read them as they are (tests/performance/straight-in.test.mjs).
//
// Each coach has one standing link per guest tool (/t/<64 hex>). Opening it starts a fresh private copy: the work is
// kept only in that browser (localStorage, under KEEP_PREFIX + the copy's id) and deleted after KEEP_DAYS; the tab
// remembers which copy is its own (sessionStorage), so a reload carries on and a second opening of the link starts
// afresh. Nothing reaches the database until Save at the end (tool_link_save). After saving, the browser keeps the key
// the database handed back (the save's own), to update or delete it; the emailed one-time link (/t/back/<64 hex>)
// hands a new browser a key of its own.

export const KEEP_PREFIX = 'clarity-straight-in:';
export const TAB_PREFIX = 'clarity-straight-in-tab:';
export const KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const HEX64 = /^[0-9a-f]{64}$/;

/** The guest tools a standing link opens, in the Tools page's order, with the words a search matches. */
export const STRAIGHT_IN_TOOLS = [
  { tool: 'grow', label: 'Get unstuck', words: 'get unstuck goal stuck options grow plan next step' },
  { tool: 'give-feedback', label: 'Give difficult feedback', words: 'give difficult feedback script tough conversation' },
  { tool: 'prepare-conversation', label: 'Prepare for a difficult conversation', words: 'prepare for a difficult conversation hard talk plan' },
  // 186 (17:55 point 1): the outside Health Check straight in, with no email and no code first.
  { tool: 'health-check', label: 'Strategic Alignment Health Check', words: 'strategic alignment team projects objective hc' },
];

export const tokenOf = (raw) => (typeof raw === 'string' && HEX64.test(raw) ? raw : null);

/**
 * The tools whose name or words hold every word typed, best first: a name that starts with the search, then a name
 * that holds it, then the other words. An empty search lists every tool.
 */
export function searchTools(tools, query) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!q) return tools.slice();
  const parts = q.split(' ');
  const scored = tools.map((t, i) => {
    const name = String(t.label || '').toLowerCase();
    const all = `${name} ${t.words || ''}`.toLowerCase();
    if (!parts.every((p) => all.includes(p))) return null;
    const score = name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2;
    return { t, score, i };
  }).filter(Boolean);
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map((x) => x.t);
}

/** The Zoom-ready line Copy link puts on the clipboard (Tim's words, 17:55). */
export const linkLine = (url) => `Here’s the link: ${String(url || '').trim()}`;

/** A fresh copy's id: 16 random hex characters. */
export function newCopyId(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return Array.from(random(8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Deletes every kept copy older than KEEP_DAYS, and anything kept under the prefix that can't be read. */
export function purgeOld(storage, now = Date.now()) {
  if (!storage) return 0;
  let gone = 0;
  const keys = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(KEEP_PREFIX)) keys.push(k);
    }
  } catch {
    return 0;
  }
  for (const k of keys) {
    let at = NaN;
    try { at = Number(JSON.parse(storage.getItem(k) || 'null')?.at); } catch { /* unreadable: deleted */ }
    if (!Number.isFinite(at) || now - at > KEEP_DAYS * DAY_MS || at - now > DAY_MS) {
      try { storage.removeItem(k); gone += 1; } catch { /* nothing more to do */ }
    }
  }
  return gone;
}

/** This tab's copy for a link: the id it already has (a reload), or a fresh one (a new opening). */
export function tabCopyId(token, session, makeId = newCopyId) {
  const key = TAB_PREFIX + token;
  try {
    const had = session?.getItem(key);
    if (had && /^[0-9a-f]{16}$/.test(had)) return had;
  } catch { /* a fresh one */ }
  const id = makeId();
  try { session?.setItem(key, id); } catch { /* this load only */ }
  return id;
}

/** What a browser kept of one copy, read safely: { tool, plan, phase, view, email, shared, reached, account, at } or null. */
export function readCopy(storage, copyId) {
  try {
    const v = JSON.parse(storage?.getItem(KEEP_PREFIX + copyId) || 'null');
    if (!v || typeof v !== 'object' || typeof v.tool !== 'string') return null;
    return {
      tool: v.tool,
      plan: v.plan && typeof v.plan === 'object' ? v.plan : null,
      phase: ['tool', 'end', 'saved'].includes(v.phase) ? v.phase : 'tool',
      view: typeof v.view === 'string' && HEX64.test(v.view) ? v.view : null,
      email: typeof v.email === 'string' ? v.email.slice(0, 254) : '',
      // Who sees it once saved (the Health Check's eye, rule 12): You and Tim unless chosen otherwise.
      shared: v.shared !== false,
      // The Health Check's results have been seen, so an edit goes back to them.
      reached: v.reached === true,
      // The saved email already has an account ("Sign in to keep it with your other work").
      account: v.account === true,
      at: Number(v.at) || 0,
    };
  } catch {
    return null;
  }
}

export function keepCopy(storage, copyId, value, now = Date.now()) {
  try { storage?.setItem(KEEP_PREFIX + copyId, JSON.stringify({ ...value, at: now })); return true; } catch { return false; }
}

export function forgetCopy(storage, copyId) {
  try { storage?.removeItem(KEEP_PREFIX + copyId); } catch { /* nothing kept */ }
}

/** The calm line for a refused save, from tool_link_save's error. */
export function saveProblem(error) {
  if (error === 'email') return 'That email doesn’t look right. Check it and try again.';
  if (error === 'too_long') return 'That’s too long to save. Shorten it and try again.';
  if (error === 'limit') return 'That’s as many as can be saved with this email today. Try again tomorrow.';
  if (error === 'invalid') return 'This link isn’t working any more. Ask your coach for a new one.';
  return 'That didn’t save. Check your connection and try again.';
}

/**
 * Where the emails after Save are asked for (NEXT.md 9 Dec 17:55; 186). The live site's /api answers; anywhere else with
 * no /api (a 404) and a local stand-in for its database, the stand-in's copy of the same server code writes them to its
 * sent file (tests/scale/stack.mjs, /standin/v1/tool-return); a preview sends nothing.
 */
export function standInSendUrl({ status, live, base }) {
  if (status !== 404 || live) return null;
  const b = String(base || '').replace(/\/$/, '');
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(b) ? `${b}/standin/v1/tool-return` : null;
}

/** The coach's clients whose name holds every word typed, best first (a name that starts with it), at most 8. */
export function pickClients(clients, query) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!q || !Array.isArray(clients)) return [];
  const parts = q.split(' ');
  return clients
    .filter((c) => c && c.id && c.name && c.status !== 'past' && !c.account_deleted_at)
    .map((c) => ({ c, n: String(c.name).toLowerCase() }))
    .filter(({ n }) => parts.every((p) => n.includes(p)))
    .sort((a, b) => (b.n.startsWith(q) - a.n.startsWith(q)) || a.n.localeCompare(b.n))
    .slice(0, 8)
    .map(({ c }) => c);
}

/** B400 (NEXT.md 10 Dec 00:22 point 2): the one line the Tools page shows for the saved work, its rows behind it. */
export const savedLine = (n) => `Saved from your links (${n})`;

// B446 (NEXT.md 10 Dec 12:22 q; dead end, J8): once saved, a person with no account is offered "Create my free account"
// under "Saved.", the email they saved with carried over (in the router's state, never the address: fix list 4, w), as
// GuestLink's end offers it. The words are GuestLink's and the outside Health Check's, one set per tool.
export const ACCOUNT_OFFER = Object.freeze({
  grow: { line: 'Plan this into your week with The Clarity Portal, your personal performance tool.', sub: 'It’s free, and this plan moves into it.' },
  'give-feedback': { line: 'Keep your scripts and plan when to use them with The Clarity Portal, your personal performance tool.', sub: 'It’s free, and this script moves into it.' },
  'prepare-conversation': { line: 'Keep your plans and see them through with The Clarity Portal, your personal performance tool.', sub: 'It’s free, and this plan moves into it.' },
  'health-check': { line: 'Keep all your work in The Clarity Portal, your personal performance tool.', sub: 'It’s free, and this Health Check moves into it.' },
});
export const accountOfferFor = (tool) => ACCOUNT_OFFER[tool] || ACCOUNT_OFFER.grow;
/** Saved, and the email has no account yet (an account gets "Sign in to keep it with your other work" instead). */
export const offersAccount = ({ saved, account }) => saved === true && account !== true;
/** The return email's "Create my free account" opens the one-time link with this ending: it keeps the work in that
 * browser and goes straight on to Create my account with the email (ComeBack); a used link goes there without it. */
export const CREATE_ACCOUNT_HASH = '#create-account';
/** The router state Create my account reads (CreateAccount.jsx: `location.state.email`). */
export const signUpWith = (email) => ({ email: String(email || '').trim().slice(0, 254) });

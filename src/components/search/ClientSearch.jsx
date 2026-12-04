import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePlanOffer } from '../plans/PlanGate';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { useBackCloses, useIsPhone } from '../design';
import { deviceKey, readJson, writeJson } from '../../lib/deviceStore';
import { getLocalDateKey } from '../../lib/dateFormatter';
import { readSearchItems } from '../../lib/search/read';
import { actionEntries, toolEntries } from '../../lib/search/tools';
import { DATE_RANGES, rankResults, withRecent } from '../../lib/search/rank';
import { itemMeanings, pruneMeanings, queryMeaning, resetMeaning } from '../../lib/search/meaning';
import './search.css';

// The client search (client-search.md; Tim approved the mock-up, 30 Nov 14:30). One box, "Search everything": the
// person's tools, what they've written and their coaching, one list, best match first, by words and by meaning (077:
// Supabase's own model, so nothing they wrote goes to an outside AI company). Opened from the glass (the menu column
// on a laptop, the header on a phone), Home's box, or Cmd or Ctrl and K; Escape and × close it and give the keyboard
// back to what opened it. A result opens its page at the match (FindOnArrival).

export const GLASS = (
  <svg className="ds-glass" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="8.75" cy="8.75" r="6" /><path d="M13.2 13.2 18 18" /></svg>
);

/** The magnifying glass (20px, 1.5px lines, a 44px tap area, named "Search"). */
export function SearchGlass({ className = '' }) {
  const search = useContext(SearchContext);
  if (!search) return null;
  return (
    <button type="button" className={`ds-glass-btn ${className}`.trim()} aria-label="Search" aria-haspopup="dialog" onClick={(e) => search.open('', e.currentTarget)}>
      {GLASS}
    </button>
  );
}

/** Home's box: looks like the search box, opens the panel. */
export function SearchBox({ className = '' }) {
  const search = useContext(SearchContext);
  if (!search) return null;
  return (
    <button type="button" className={`ds-search-box ${className}`.trim()} aria-haspopup="dialog" onClick={(e) => search.open('', e.currentTarget)}>
      {GLASS}
      <span>Search everything</span>
    </button>
  );
}

/** The date switch (client-search.md, item 7): one joined switch, equal parts, This week to Any time. */
export function DateSwitch({ value, onChange }) {
  return (
    <div className="ds-seg ds-seg--equal ds-seg--placed ds-search-dates" role="group" aria-label="When">
      {DATE_RANGES.map((r) => (
        <button key={r.value} type="button" className="ds-seg-btn" aria-pressed={value === r.value} onClick={() => onChange(r.value)}>{r.label}</button>
      ))}
    </div>
  );
}

const SearchContext = createContext(null);
export const useClientSearch = () => useContext(SearchContext);
const recentKey = (userId) => deviceKey('cache', userId, 'recent-searches');
const ITEMS_FRESH_MS = 60 * 1000;

/** The search's provider: the panel, the shortcut and opening at the match, for every client page inside the frame. */
export function ClientSearch({ children, enabled = true }) {
  const { user } = useContext(AuthContext);
  const userId = user?.id || null;
  // Another person signed in on this device: nothing of the last one's search stays in memory.
  const lastUser = useRef(userId);
  useEffect(() => { if (lastUser.current !== userId) { itemsCache = null; resetMeaning(); lastUser.current = userId; } }, [userId]);
  const [state, setState] = useState({ open: false, q: '' });
  const opener = useRef(null);
  const open = useCallback((q = '', from = null) => {
    opener.current = from || document.activeElement;
    setState({ open: true, q });
  }, []);
  const close = useCallback(() => {
    setState((s) => ({ ...s, open: false }));
    const back = opener.current;
    // Back to what opened it, or the glass that's on show.
    requestAnimationFrame(() => {
      const glass = [...document.querySelectorAll('.ds-glass-btn')].find((b) => b.offsetParent);
      (back && back.isConnected && back.offsetParent ? back : glass)?.focus?.({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    // Cmd and K on a Mac (Ctrl and K there deletes to the line's end in a box), Ctrl and K elsewhere.
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    const onKey = (e) => {
      if (!enabled) return;
      if (state.open && e.key === 'Escape') { e.preventDefault(); close(); return; }
      if ((mac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        if (!state.open) open('', document.activeElement);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close, state.open, enabled]);
  const value = useMemo(() => (enabled ? { open, close, isOpen: state.open } : null), [open, close, state.open, enabled]);
  return (
    <SearchContext.Provider value={value}>
      {children}
      {enabled && state.open && userId && createPortal(<SearchPanel userId={userId} first={state.q} onClose={close} />, document.body)}
      <FindOnArrival />
    </SearchContext.Provider>
  );
}

let itemsCache = null; // { userId, at, items, hasCoach }

function SearchPanel({ userId, first, onClose }) {
  const navigate = useNavigate();
  // A tool someone can't use: its plan's tag on the row, and the plan pop-up instead of the tool (follow-up 11c).
  const { lockedTool, offer } = usePlanOffer();
  const toolOf = (r) => (r.kind === 'tool' && String(r.key).startsWith('tool:') ? String(r.key).slice(5) : null);
  const isPhone = useIsPhone();
  const [q, setQ] = useState(first || '');
  const [range, setRange] = useState('any');
  const [data, setData] = useState(() => (itemsCache?.userId === userId ? itemsCache : null));
  const [vectors, setVectors] = useState(null);
  const [queryVector, setQueryVector] = useState(null);
  // Only strings, whatever the device holds (the break-it tester: odd saved values stopped the page).
  const [recent, setRecent] = useState(() => { const kept = readJson(recentKey(userId)); return Array.isArray(kept) ? kept.filter((x) => typeof x === 'string').slice(0, 5) : []; });
  const input = useRef(null);
  const panel = useRef(null);
  useBackCloses(true, onClose);

  // The person's things: what was read a moment ago, else read now (their own reads only).
  useEffect(() => {
    let live = true;
    if (itemsCache?.userId === userId && Date.now() - itemsCache.at < ITEMS_FRESH_MS) return undefined;
    readSearchItems(userId).then((r) => {
      // Offline (nothing read), what was read earlier this visit stays (the functionality tester).
      if (!r.items.length && itemsCache?.userId === userId && itemsCache.items.length) { if (live) setData(itemsCache); return; }
      itemsCache = { userId, at: Date.now(), ...r };
      if (live) setData(itemsCache);
    }, () => { if (live) setData((d) => d || { items: [], hasCoach: false }); });
    return () => { live = false; };
  }, [userId]);
  // Meaning for their things, quietly, once they're in (nothing when the model isn't there).
  useEffect(() => {
    if (!data?.items?.length) return undefined;
    let live = true;
    itemMeanings(data.items, { ownerId: userId }).then((m) => {
      if (live) setVectors(m);
      if (data.complete) pruneMeanings(userId, new Set(data.items.map((i) => i.key))).catch(() => {});
    }, () => {});
    return () => { live = false; };
  }, [data, userId]);
  // The search's own meaning, a moment after typing stops.
  useEffect(() => {
    const words = q.trim();
    if (words.length < 3) { setQueryVector(null); return undefined; }
    let live = true;
    const t = setTimeout(() => { queryMeaning(words).then((v) => { if (live) setQueryVector(v); }, () => {}); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  useEffect(() => { input.current?.focus(); }, []);
  // No page behind it scrolls while it's open.
  useEffect(() => {
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = was; };
  }, []);

  const all = useMemo(() => [...toolEntries(), ...actionEntries({ hasCoach: data?.hasCoach === true }), ...(data?.items || [])], [data]);
  const results = useMemo(() => (q.trim() ? rankResults(all, q, { range, today: getLocalDateKey(), vectors, queryVector }) : []), [all, q, range, vectors, queryVector]);
  const typed = q.trim().length > 0;
  const loading = typed && !data;

  const choose = (r) => {
    const key = toolOf(r);
    if (key && lockedTool(key)) { onClose?.(); offer(key); return; }
    const next = withRecent(recent, q);
    writeJson(recentKey(userId), next);
    setRecent(next);
    onClose();
    const to = r.to || {};
    const state = { ...(to.state || {}), ...(r.find ? { find: r.find } : {}) };
    navigate(`${to.path || '/welcome'}${to.search || ''}${to.hash || ''}`, { state });
  };
  // Tab stays inside the panel.
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !panel.current) return;
    const stops = [...panel.current.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent);
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const close = (
    <button type="button" className="ds-search-x" aria-label="Close search" onClick={onClose}><span className="ds-x" aria-hidden="true" /></button>
  );
  const count = !typed ? '' : loading ? 'Searching' : results.length ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'No results';
  return (
    <div className="ui-root ds-portal ds-search-root">
      <div className="ds-search-scrim" onClick={onClose} aria-hidden="true" />
      <div ref={panel} className="ds-search-panel" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKeyDown}>
        <div className="ds-search-top">
          {isPhone ? close : <span className="ds-search-glass" aria-hidden="true">{GLASS}</span>}
          <label className="ds-sr" htmlFor="ds-search-q">Search</label>
          <input
            id="ds-search-q"
            ref={input}
            className="ds-search-q"
            placeholder="Search everything"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={120}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); choose(results[0]); } }}
          />
          {!isPhone && close}
        </div>
        <div className="ds-search-res">
          {!typed && (
            <>
              <div className="ds-search-empty">
                <p className="ds-search-empty-b">Search everything in your portal.</p>
                <p className="ds-search-empty-s">Your tools, what you’ve written, your sessions and your agreement.</p>
              </div>
              {recent.length > 0 && (
                <>
                  <h2 className="ds-label ds-search-label">Recent searches</h2>
                  {recent.map((r) => (
                    <button key={r} type="button" className="ds-search-row" onClick={() => { setQ(r); input.current?.focus(); }}>
                      <span className="ds-search-name">{r}</span>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
          {typed && (
            <div className="ds-search-when">
              <DateSwitch value={range} onChange={setRange} />
            </div>
          )}
          {typed && loading && <p className="ds-search-empty-s">Searching your writing…</p>}
          {typed && !loading && results.length === 0 && (
            <div className="ds-search-empty">
              <p className="ds-search-empty-b">{`Nothing matches “${q.trim()}”.`}</p>
              <p className="ds-search-empty-s">Try a tool’s name, a word you wrote, or a word from your agreement.</p>
            </div>
          )}
          {typed && results.map((r) => (
            <button key={r.key} type="button" className={`ds-search-row${lockedTool(toolOf(r)) ? ' ds-search-row--tagged' : ''}`} onClick={() => choose(r)}
              aria-label={lockedTool(toolOf(r))?.label || undefined} aria-haspopup={lockedTool(toolOf(r)) ? 'dialog' : undefined}>
              {lockedTool(toolOf(r)) && <span className="ds-plan-tag" aria-hidden="true">{lockedTool(toolOf(r)).tag}</span>}
              <span className="ds-search-name">{r.titleParts.map((p, i) => (p.match ? <mark key={i} className="ds-search-hit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</span>
              {r.line && <small className="ds-search-line">{r.line}</small>}
              {r.snippet && <span className="ds-search-snip">{r.snippetParts.map((p, i) => (p.match ? <mark key={i} className="ds-search-hit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</span>}
            </button>
          ))}
        </div>
        <p className="ds-sr" aria-live="polite">{count}</p>
      </div>
    </div>
  );
}

/**
 * Opening a result at the match (client-search.md, item 8): once the page has drawn the words, they're scrolled into
 * view and briefly highlighted. Drawn with the browser's own highlights (CSS.highlights), so nothing React drew is
 * changed; where there are none, the words are only scrolled to.
 */
export function FindOnArrival() {
  const location = useLocation();
  const find = location.state?.find;
  useEffect(() => {
    const words = String(find || '').trim();
    if (!words) return undefined;
    let stop = false;
    let clear = null;
    const opened = new Set();
    const started = Date.now();
    const look = () => {
      if (stop) return;
      const root = document.querySelector('main') || document.body;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const target = words.toLowerCase();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const at = n.textContent.toLowerCase().indexOf(target);
        if (at < 0) continue;
        // In a folded part (an agreement's clause): open it, as a press on its heading would, and look again.
        if (!n.parentElement?.offsetParent) {
          const details = n.parentElement?.closest('details:not([open])');
          if (details) { details.open = true; setTimeout(look, 200); return; }
          const holder = n.parentElement?.closest('[id]');
          const opener = holder && document.querySelector(`[aria-controls~="${CSS.escape(holder.id)}"][aria-expanded="false"]`);
          if (opener && !opened.has(opener)) { opened.add(opener); opener.click(); setTimeout(look, 250); return; }
          continue;
        }
        const range = document.createRange();
        range.setStart(n, at);
        range.setEnd(n, at + target.length);
        // The words themselves in the middle of the screen (a long entry's paragraph can be taller than the screen).
        const box = range.getBoundingClientRect();
        window.scrollBy({ top: box.top + box.height / 2 - window.innerHeight / 2, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        if (globalThis.CSS?.highlights && typeof globalThis.Highlight === 'function') {
          globalThis.CSS.highlights.set('ds-find', new globalThis.Highlight(range));
          clear = setTimeout(() => globalThis.CSS.highlights.delete('ds-find'), 2400);
        }
        return;
      }
      if (Date.now() - started < 6000) setTimeout(look, 250);
    };
    const first = setTimeout(look, 150);
    return () => { stop = true; clearTimeout(first); if (clear) clearTimeout(clear); globalThis.CSS?.highlights?.delete?.('ds-find'); };
  }, [find, location.key]);
  return null;
}

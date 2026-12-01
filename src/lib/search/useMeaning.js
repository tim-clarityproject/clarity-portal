// The search's meaning for any list of things (077), as a hook: their numbers (kept, or made now by Supabase's own
// model and kept) and the numbers of what was typed, a moment after typing stops. Both stay empty while the model
// isn't there, and the search is words only.
import { useEffect, useState } from 'react';
import { itemMeanings, queryMeaning } from './meaning';

export function useMeaning(items, q, { ownerId, minLength = 3 } = {}) {
  const [vectors, setVectors] = useState(null);
  const [queryVector, setQueryVector] = useState(null);
  const typed = String(q || '').trim();
  const ready = typed.length >= minLength && Boolean(ownerId) && items.length > 0;
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    itemMeanings(items, { ownerId }).then((m) => { if (live) setVectors(m); }, () => {});
    return () => { live = false; };
  }, [ready, items, ownerId]);
  useEffect(() => {
    if (!ready) { setQueryVector(null); return undefined; }
    let live = true;
    const t = setTimeout(() => { queryMeaning(typed).then((v) => { if (live) setQueryVector(v); }, () => {}); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [ready, typed]);
  return { vectors: ready ? vectors : null, queryVector: ready ? queryVector : null };
}

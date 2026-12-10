import { supabase } from '../supabase';
import { markColumns } from './columnReady.js';
import { WEEK_OF_KEY, weekOfReady } from './weekOf.js';

// B460 (NEXT.md 10 Dec 18:22 answer 4i): whether 197 has run is learnt with one read at sign-in, never a write, so a
// person with no to-dos (whose own reads bring back no row to learn it from) files a later week's Quick add as "Week of
// Mon 14 Dec" too. The read asks for the column and no rows (`limit 0`): with 197 the database answers an empty list;
// before it, it refuses the read as a column not there (42703, one of app_errors' expected codes, so nothing is
// recorded), and the portal keeps the old, safe way (the week's first day) with no refused write. Offline, nothing is
// learnt and the next sign-in asks again; once seen it is kept on the device (a migration is never undone).

let asking = null;

/** Asks once a visit; answers whether 197 is known to be there. */
export function learnWeekOf() {
  if (weekOfReady()) return Promise.resolve(true);
  if (asking) return asking;
  asking = Promise.resolve()
    .then(() => supabase.from('todos').select('planned_week_of').limit(0))
    .then(({ error }) => {
      if (!error) { markColumns(WEEK_OF_KEY); return true; }
      // Not there yet: asked again only on the next visit. Anything else (offline, no answer): asked again next time.
      if (!(String(error.code || '') === '42703' || /does not exist|could not find/i.test(String(error.message || '')))) asking = null;
      return false;
    })
    .catch(() => { asking = null; return false; });
  return asking;
}

/** For Quick add: waits at most `ms` for the answer (a slow network never holds the to-do), then decides. */
export function weekOfKnownSoon(ms = 1500) {
  if (weekOfReady()) return Promise.resolve(true);
  return Promise.race([learnWeekOf(), new Promise((r) => { setTimeout(() => r(weekOfReady()), ms); })]);
}

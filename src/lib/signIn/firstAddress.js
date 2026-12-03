// The address the app was opened at, read as the app starts (src/lib/supabase.js imports this before it makes the
// client). Since every page became its own part (scale check, step 3, 22 Nov), the sign-in pages and
// src/lib/signIn/linkSession.js load only once their route draws, and by then supabase-js has already swapped an email
// link's or Google's one-time code and taken it out of the address, and told its listeners a reset link was opened.
// So what the address held, and whether a reset link's code was swapped, are kept here from the very start (the Part 5
// sweep found a reset link opened in the browser that asked for it showing Link not working).
import { SIGN_IN_PATHS } from './addresses';
import { linkPage } from './linkRules';

const read = () => {
  try {
    return { pathname: window.location.pathname, search: window.location.search, hash: window.location.hash };
  } catch {
    return { pathname: '', search: '', hash: '' };
  }
};

// A link that carries its own token, landed somewhere other than the page that finishes its kind: the site's root
// (Supabase sends a link there when the page that asked isn't on its allowed list) or an address with a doubled slash
// (a Site URL saved with a slash on its end). It is put on its own page before the app's routes read the address.
function toItsOwnPage() {
  try {
    const query = new URLSearchParams(window.location.search);
    if (!query.get('token_hash')) return;
    const page = linkPage(query.get('type'), SIGN_IN_PATHS);
    if (!page || page === window.location.pathname) return;
    window.history.replaceState(window.history.state, '', `${page}${window.location.search}${window.location.hash}`);
  } catch { /* the address stays as it came */ }
}
toItsOwnPage();

/** The address as the app opened, after a token link was put on its own page: { pathname, search, hash }. */
export const FIRST_ADDRESS = Object.freeze(read());

// Supabase says "a reset link was opened" with its own event, once, as it swaps the link's code: heard from the moment
// the client is made, so it is never missed while a page is still loading.
let recovery = false;
export const heardRecovery = () => recovery;

/** Called by src/lib/supabase.js straight after the client is made. */
export function listenForRecovery(client) {
  try {
    client.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') recovery = true;
    });
  } catch { /* no reset link is ever taken as opened */ }
}

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { codeWasSwapped, noteStands } from './linkRules';
import { FIRST_ADDRESS, heardRecovery } from './firstAddress';

// The kinds of email link a page may finish by itself (see verifyLanding).
const LINK_TYPES = ['signup', 'invite', 'recovery', 'email_change', 'email'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A token link landed on the site's root is put on its own page as the app starts (firstAddress.js).

// What the address held when the app first loaded. Supabase swaps an
// email link's or Google's one-time code for a session by itself and then
// tidies the address, so this is read from the address kept as the app
// started (firstAddress.js), never from the address as it is now.
function readLanding() {
  try {
    const query = new URLSearchParams(FIRST_ADDRESS.search);
    const hash = new URLSearchParams(FIRST_ADDRESS.hash.replace(/^#/, ''));
    const get = (name) => query.get(name) || hash.get(name) || '';
    const tokenHash = query.get('token_hash') || '';
    const type = query.get('type') || '';
    return {
      path: FIRST_ADDRESS.pathname,
      hadCode: Boolean(get('code') || tokenHash || get('access_token')),
      code: Boolean(query.get('code')),
      tokenHash: LINK_TYPES.includes(type) ? tokenHash : '',
      type: LINK_TYPES.includes(type) ? type : '',
      error: get('error') || get('error_code') || '',
      errorCode: get('error_code') || '',
      errorDescription: get('error_description') || '',
    };
  } catch {
    return { path: '', hadCode: false, code: false, tokenHash: '', type: '', error: '', errorCode: '', errorDescription: '' };
  }
}

const LANDING = readLanding();
const NOTHING = { hadCode: false, code: false, tokenHash: '', type: '', error: '', errorCode: '', errorDescription: '' };

/** What this visit's own address held, if this page is the one it landed on. */
export function landingFor(pathname) {
  return LANDING.path === pathname ? LANDING : { ...NOTHING, path: pathname };
}

/** True when the person closed or cancelled Google's own page. */
export function cancelledAtGoogle(landing) {
  return landing.error === 'access_denied' || /denied|cancel/i.test(landing.errorDescription || '');
}

// Supabase's "a reset link was opened" is heard from the moment the client is made (firstAddress.js).

// A link that carries its own one-time token ("token_hash" with its
// "type": the form Supabase gives for links that must open on any device,
// and the only form an invite can take, since nobody's browser asked for
// it). The page finishes it itself, once, then tidies the address so a
// refresh never spends the token twice.
let verifying = null;
// B224 (cycle 25; NEXT.md 9 Dec 09:22 item 2): an invite's token is handed in only when the person acts on the page
// (Set my password, Continue with Google), never as it opens, so a mail scanner's check or a reload can't spend it and
// the owner can send the invite again until a password is set (Google Workspace's and Slack's invites work this way).
export const HANDED_IN_ON_ACTION = Object.freeze(['invite']);
const noAnswer = (error) => error?.name === 'AuthRetryableFetchError' || [0, 502, 503, 504, 520, 521, 522, 523, 524].includes(error?.status);
function verifyLanding() {
  if (!LANDING.tokenHash || !LANDING.type) return null;
  if (!verifying) {
    verifying = (async () => {
      try {
        const hand = () => supabase.auth.verifyOtp({ token_hash: LANDING.tokenHash, type: LANDING.type }).catch((error) => ({ data: null, error }));
        let { data, error } = await hand();
        // No answer (a dropped connection, or the database not answering
        // for a moment) is not a link that has run out: the token is still
        // good, so it is handed in once more before anything is said (the
        // break-it tester, 13 Nov).
        if (error && noAnswer(error)) {
          await sleep(1500);
          ({ data, error } = await hand());
        }
        if (error) {
          // A link held back until the person acts may be tried again (no answer this time, say); others are spent.
          if (HANDED_IN_ON_ACTION.includes(LANDING.type)) verifying = null;
          return { session: null };
        }
        // A change of email with two links (Supabase's "Secure email
        // change"): the first one opened is taken, and gives no sign-in
        // until the other is opened too.
        const half = !data?.session?.user && LANDING.type === 'email_change';
        if (!data?.session?.user && !half) return { session: null };
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('token_hash');
          url.searchParams.delete('type');
          window.history.replaceState(window.history.state, '', url.toString());
        } catch { /* the address keeps it; the token is spent either way */ }
        return half ? { session: null, half: true } : { session: data.session };
      } catch {
        return { session: null };
      }
    })();
  }
  return verifying;
}

/**
 * The invite's own link, handed in now (B224): the session it brings, or null when it has run out or been used. Only
 * for this visit's invite link; anything else gives null.
 */
export async function handInInvite() {
  if (!LANDING.tokenHash || LANDING.type !== 'invite') return null;
  const v = await verifyLanding();
  return v?.session || null;
}

/** The token of this visit's invite link, not handed in yet (B224), or ''. */
export const inviteTokenOf = (landing) => (landing?.tokenHash && landing.type === 'invite' ? landing.tokenHash : '');

/**
 * A change-of-email link opened on this visit, and how it went: null when
 * this visit had no such link, otherwise a promise of
 *   'done'    the email has changed (and this device is signed in);
 *   'half'    this link is taken, and the other address's link is still to open;
 *   'failed'  the link has run out or was used.
 * The Email page sits inside the portal, so someone who opens the link in
 * a browser that isn't signed in is sent to Sign in before that page ever
 * shows. The link is therefore finished here, as soon as the app loads,
 * whoever is or isn't signed in (Tim, 13 Nov: links work on any device).
 */
let changedFor = '';
export const emailChangeLink = (LANDING.path === '/my-account/email' && LANDING.type === 'email_change' && LANDING.tokenHash)
  ? verifyLanding().then((v) => {
    if (v?.session) {
      changedFor = v.session.user?.id || '';
      return 'done';
    }
    return v?.half ? 'half' : 'failed';
  })
  : null;

// How the link went is said once on the Email page, and "Saved" only to
// the account whose email it changed: never again on a later visit to the
// page, and never to someone else who signs in on this tab afterwards
// (the break-it tester, 13 Nov).
let emailChangeSaid = false;
/**
 * The outcome to say on the Email page for `userId`, or '' when it has
 * been said already or isn't theirs. `emailChangeWasSaid()` once it is on the page.
 */
export function emailChangeToSay(outcome, userId) {
  if (emailChangeSaid || !outcome) return '';
  if (outcome === 'done' && changedFor !== userId) return '';
  return outcome;
}
export function emailChangeWasSaid() {
  emailChangeSaid = true;
}

/**
 * Waits for the session an email link or Google brings.
 *   'checking'  still waiting
 *   'ready'     signed in
 *   'expired'   the address says the link has run out or was used
 *   'used'      there was a one-time code, but it gave no session
 *   'none'      no code and no session: someone opened the page directly
 *   'waiting'   an invite's link, not handed in yet: the page hands it in when the person acts (handInInvite; B224)
 *
 * `fromLink` is true only when this visit's own link gave the session
 * (never for a session that was already on the device), and `kind` says
 * what the link was: 'recovery' for a reset link, 'invite', 'signup',
 * 'email_change', otherwise 'signIn'. A page that lets someone do
 * something only a link allows (New password, the invite) asks these,
 * never `status` alone.
 */
export function useLinkSession(pathname, { waitMs = 8000 } = {}) {
  const landing = landingFor(pathname);
  const [result, setResult] = useState({ status: landing.error ? 'expired' : 'checking', user: null, fromLink: false, kind: '' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (landing.error) return;
    const run = async () => {
      const done = (session, fromLink, kind = '') => setResult({ status: 'ready', user: session.user, fromLink, kind: fromLink ? kind : '' });
      const stop = (status) => setResult({ status, user: null, fromLink: false, kind: '' });
      // B224: an invite's link waits for the person to act ('waiting'), its token unspent.
      if (inviteTokenOf(landing)) return stop('waiting');
      if (landing.tokenHash) {
        const verified = await verifyLanding();
        return verified?.session ? done(verified.session, true, landing.type) : stop('expired');
      }
      const swapped = () => codeWasSwapped(landing);
      const kind = () => (heardRecovery() ? 'recovery' : 'signIn');
      const first = await supabase.auth.getSession().catch(() => null);
      if (first?.data?.session?.user) return done(first.data.session, swapped(), kind());
      if (!landing.hadCode) return stop('none');
      let found = null;
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user && (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED')) found = session;
      });
      let waited = 0;
      while (!found && waited < waitMs) {
        await sleep(150);
        waited += 150;
        if (!found && waited % 600 === 0) {
          const late = await supabase.auth.getSession().catch(() => null);
          if (late?.data?.session?.user) found = late.data.session;
        }
      }
      data?.subscription?.unsubscribe();
      if (!found) {
        const last = await supabase.auth.getSession().catch(() => null);
        if (last?.data?.session?.user) found = last.data.session;
      }
      return found ? done(found, swapped(), kind()) : stop('used');
    };
    run();
  }, []);

  return { ...result, landing };
}

// A link opened in this tab a little while ago, for this very account
// (linkRules.js): kept so a refresh still shows its page.
export function noteLinkOpened(key, userId) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), id: userId }));
  } catch { /* a refresh then shows Link not working */ }
}

export function linkOpenedJustNow(key, userId) {
  try {
    return noteStands(window.sessionStorage.getItem(key), userId);
  } catch {
    return false;
  }
}

export function forgetLinkOpened(key) {
  try {
    window.sessionStorage.removeItem(key);
  } catch { /* nothing kept */ }
}

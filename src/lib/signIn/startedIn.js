// Two Home Screen apps, one sign-in (APP2; Tim, 7 Dec 17:46, NEXT.md 17:50).
//
// The Clarity Portal (the client app, public/manifest.webmanifest, start /welcome) and Clarity Coach (the coach app,
// public/coach-app/manifest.webmanifest, start /coach) share one account. Where a sign-in lands is decided by the app
// it started in, never by the person's role: Sign in (/auth/login) always lands on the client side, even for a coach;
// Coach sign in (/coach/sign-in) lands in the coach portal. The sign-in page says which app it is as it opens, and
// the answer is kept for the tab (sessionStorage) and, for Google's round trip, on the device for 20 minutes: an iOS
// Home Screen app can come back from Google without its tab's storage, and each iOS Home Screen app has its own
// device storage, so the device copy is that app's own.

const KEY = 'clarity-sign-in-started-in';
/** How long the device's copy counts: long enough for Google's round trip, never for the next sign-in. */
export const STARTED_IN_MS = 20 * 60 * 1000;

const APPS = new Set(['client', 'coach']);

/** The app a sign-in page belongs to. */
export function appOfSignInPage(coach) {
  return coach ? 'coach' : 'client';
}

/** Where a sign-in started in `app` lands when nothing else was asked for. */
export function landingForApp(app) {
  return app === 'coach' ? '/coach' : '/welcome';
}

/** Reads a device copy ({ app, at }) as of `now`: the app, or null once it's too old or unreadable. */
export function readStartedIn(raw, now = Date.now()) {
  if (!raw) return null;
  try {
    const kept = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!kept || !APPS.has(kept.app)) return null;
    const at = Number(kept.at);
    if (!Number.isFinite(at) || now - at < 0 || now - at > STARTED_IN_MS) return null;
    return kept.app;
  } catch {
    return null;
  }
}

/** Notes the app this sign-in started in (each sign-in page calls it as it opens). */
export function noteStartedIn(app, now = Date.now()) {
  if (!APPS.has(app)) return;
  try { window.sessionStorage.setItem(KEY, app); } catch { /* the device copy carries it */ }
  try { window.localStorage.setItem(KEY, JSON.stringify({ app, at: now })); } catch { /* the tab's copy carries it */ }
}

/** The app this sign-in started in: the tab's answer first, then the device's (Google's round trip), or null. */
export function startedIn(now = Date.now()) {
  try {
    const here = window.sessionStorage.getItem(KEY);
    if (APPS.has(here)) return here;
  } catch { /* the device copy */ }
  try {
    return readStartedIn(window.localStorage.getItem(KEY), now);
  } catch {
    return null;
  }
}

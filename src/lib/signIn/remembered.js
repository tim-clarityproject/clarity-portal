// The email someone just typed, kept for this tab so Check your email
// still names it after a refresh, and Forgotten your password starts with
// it filled in. Nothing else is kept, and never a password.
const KEY = 'clarity-sign-in-email';

export function rememberEmail(email) {
  try {
    if (email) window.sessionStorage.setItem(KEY, String(email).trim());
  } catch { /* the page asks again */ }
}

export function rememberedEmail() {
  try {
    return window.sessionStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function forgetEmail() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch { /* nothing kept */ }
}

// Create my free account from a guest link or the outside Health Check (fix list 4, w): the email goes across on the
// device, never in the address (?email= put it in browser history, logs and referrers). The Health Check opens the
// page in a new tab, so it can't ride in the router's state: it waits in this device's storage for 10 minutes at most
// and is taken out once Create my account has it on the screen. Sign out clears it with every 'clarity-sign-in-' key.
const HANDOVER = 'clarity-sign-in-handover-email';
const HANDOVER_MS = 10 * 60 * 1000;

export function handOverSignUpEmail(email) {
  try {
    const e = String(email || '').trim();
    if (e) window.localStorage.setItem(HANDOVER, JSON.stringify({ email: e, at: Date.now() }));
  } catch { /* the page asks for it */ }
}

/** The email handed over for Create my account: '' when there is none or it is over 10 minutes old. */
export function handedSignUpEmail(now = Date.now()) {
  try {
    const kept = JSON.parse(window.localStorage.getItem(HANDOVER) || 'null');
    const fresh = kept && typeof kept.email === 'string' && Number.isFinite(kept.at) && now - kept.at >= 0 && now - kept.at < HANDOVER_MS;
    return fresh ? kept.email.slice(0, 254) : '';
  } catch {
    return '';
  }
}

/** Once Create my account has it on the screen, it goes from the device. */
export function forgetHandedSignUpEmail() {
  try { window.localStorage.removeItem(HANDOVER); } catch { /* nothing kept */ }
}

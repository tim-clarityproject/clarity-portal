import { useSyncExternalStore } from 'react';

// "Your portal is still being prepared" (polish 1, "A brand-new client"):
// while it is true the frame's menu shows Home and My Account only. The page
// that knows a client's portal isn't set up yet says so with
// setPortalPreparing(true) (and false once it is); everything else reads it.
// Kept for the visit only: nothing is stored.
let preparing = false;
const listeners = new Set();

export function setPortalPreparing(on) {
  const next = Boolean(on);
  if (next === preparing) return;
  preparing = next;
  listeners.forEach((fn) => fn());
}

export function usePortalPreparing() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => preparing, () => false);
}

// Whether the signed-in client has a coach (B125): the menu adds My coaching after Home. Kept per person for the visit
// (another person signing in on the device starts unknown); null until a read says, and the frame falls back on the
// device's copy of the preparing facts meanwhile (clientPreparing.js).
let coached = { userId: null, on: null };
const coachedListeners = new Set();

export function setPortalCoached(userId, on) {
  const next = on == null ? null : Boolean(on);
  if (coached.userId === userId && coached.on === next) return;
  coached = { userId, on: next };
  coachedListeners.forEach((fn) => fn());
}

export function usePortalCoached(userId) {
  const seen = useSyncExternalStore((fn) => { coachedListeners.add(fn); return () => coachedListeners.delete(fn); }, () => coached, () => coached);
  return userId && seen.userId === userId ? seen.on : null;
}

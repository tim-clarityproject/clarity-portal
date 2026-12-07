// Two Home Screen apps (APP2; NEXT.md, 7 Dec 17:50): every coach portal address links Clarity Coach's manifest,
// Home Screen icon and Apple title, every other address The Clarity Portal's. index.html sets them on the first paint
// (before the browser reads them); this keeps them right as someone moves between the two sides inside the app (the
// client menu's Coach portal, the coach menu's My own portal), so Add to Home Screen always makes the app of the
// page it's pressed on.

const CLIENT = { manifest: '/manifest.webmanifest', touch: '/apple-touch-icon.png?v=3', title: 'Clarity' };
const COACH = { manifest: '/coach-app/manifest.webmanifest', touch: '/coach-app/apple-touch-icon.png', title: 'Clarity Coach' };

/** The app an address belongs to: the coach portal and its sign-in pages are Clarity Coach's. */
export function appHeadFor(pathname) {
  const p = String(pathname || '').toLowerCase();
  return p === '/coach' || p.startsWith('/coach/') ? COACH : CLIENT;
}

/** Points the page's manifest, Home Screen icon and Apple title at the app of `pathname`. */
export function setAppHead(pathname, doc = globalThis.document) {
  if (!doc?.head) return;
  const want = appHeadFor(pathname);
  const set = (sel, attr, value) => { const el = doc.head.querySelector(sel); if (el && el.getAttribute(attr) !== value) el.setAttribute(attr, value); };
  set('link[rel="manifest"]', 'href', want.manifest);
  set('link[rel="apple-touch-icon"]', 'href', want.touch);
  set('meta[name="apple-mobile-web-app-title"]', 'content', want.title);
}

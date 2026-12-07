// The screen drivers for `next` (8b38a746: main with follow-ups 14 to 18). Copied from drivers/main and changed where
// next's screens changed (tests/scenarios/README.md): add.mjs (the guided Add client set-up's first three steps and the
// time zone search), setup.mjs (its kind and invoicing steps; the agreement's place search), booking.mjs (Cancel the
// session; what the client is told, by the server's own code in notices.mjs), invoice.mjs (invoices drafted from the
// engagement and sent through the server's own code; New invoice's lines), todo.mjs (follow-up 18's quick add and its
// row hooks), zone.mjs (the one search on the client page and the agreement) and client.mjs (the invoicing set's
// engagement, as Add client's set-up keeps it).
export { default as add } from './add.mjs';
export { default as client } from './client.mjs';
export { default as setup } from './setup.mjs';
export { book, move, cancel } from './booking.mjs';
export { invoice, correction } from './invoice.mjs';
export { default as todo } from './todo.mjs';
export { default as zone } from './zone.mjs';
// The device's own stand-ins (run.mjs): Zoom as on main; Google off. Since follow-up 15 the server makes the Google
// event with the client as a guest (notices.mjs runs its code), and the device's Google stand-in, an account of its own
// per browser, would remove the busy times a scenario puts in the coach's way (their calendar isn't on that account),
// which is what left the baseline's 70 bookings unverified and let 3 go through "over" a busy time already wiped.
export const standIns = { google: false, zoom: true };

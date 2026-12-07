// The screen drivers for main as it is on 7 Dec 2026 (a0456ef4). One module per part of a job; a branch whose screens
// differ copies this folder (drivers/<branch>/), changes only the modules whose screens changed, and runs with
// --drivers <branch>. Each driver takes { page, s, rec, app, api, rest, coachId, state, sent, allSent, browser }.
export { default as add } from './add.mjs';
export { default as client } from './client.mjs';
export { default as setup } from './setup.mjs';
export { book, move, cancel } from './booking.mjs';
export { invoice, correction } from './invoice.mjs';
export { default as todo } from './todo.mjs';
export { default as zone } from './zone.mjs';

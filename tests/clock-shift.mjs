// A set week for the coach suites (NEXT.md 10 Dec 09:22, answer 4k; cycle 33). The coach suites run on seed part 6,
// Alex Morgan's practice, whose dates are written as of BASE (Wednesday 25 Nov 2026) and moved to the day it is made.
// Run on whatever day the suite ran, "the 6th call" and "the newest session" landed on calendar edges by weekday and
// time (cycles 31 and 32's triage). So tests/suites/run-suites.mjs runs them in one set week: the clock everywhere
// (the stand-in's database, its sign-in stand-in, the suite's Node and every page the suite opens) reads the same
// fixed moment, SUITE_CLOCK below, and runs on from there, so every run sees the same days, dates and times.
//
// How: the runner sets CLARITY_CLOCK_OFFSET_MS (the set moment minus the real time, worked out once per run) for the
// processes it starts. Loading this module with it set moves Node's Date by that much (PGlite's now() reads Node's
// clock, so the database moves with it), and tests/mute-audio.mjs adds browserClock to every browser context, so the
// page's Date moves the same way. Without the variable nothing changes. Tokens the stand-in signs keep the real clock
// for iat and exp (realNow), because PostgREST checks them against the machine's own clock.

/** The set Monday and the moment in its week every anchored run starts at (London time). */
export const SET_MONDAY = '2026-12-07';
// SUITES_SET_AT=2026-12-12T23:30 (London) puts a run at another moment instead, to replay a day a flake was seen on.
const AT = String(process.env.SUITES_SET_AT || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
export const SET_DAY = AT ? AT[1] : '2026-12-09'; // the Wednesday: seed part 6's BASE (Wed 25 Nov) moved by exactly 2 weeks
export const SET_TIME = AT ? AT[2] : '09:30'; // after the day's first session (08:30), before its 10:00 and 14:30

/** The real time, whatever the clock is set to. */
const RealDate = globalThis.__clarityRealDate || Date;
export const realNow = () => RealDate.now();

/** The instant a London wall time names (London is UTC or UTC+1; tried both ways). */
export function londonInstant(day, hm) {
  for (const off of [0, -1]) {
    const t = Date.parse(`${day}T${hm}:00Z`) + off * 3600000;
    const shown = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new RealDate(t));
    const get = (k) => shown.find((p) => p.type === k).value;
    if (`${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}` === `${day}T${hm}`) return t;
  }
  throw new Error(`No London time ${day} ${hm}`);
}

/** The set moment (ms) and the offset that makes "now" read it. */
export const SUITE_CLOCK = londonInstant(SET_DAY, SET_TIME);
export const offsetToSetWeek = (now = realNow()) => SUITE_CLOCK - now;

/** The offset this process runs with (0: the real clock). */
export const clockOffset = () => { const n = Number(process.env.CLARITY_CLOCK_OFFSET_MS || 0); return Number.isFinite(n) ? n : 0; };

/** A browser init script (context.addInitScript(browserClock, offset)): the page's Date moved by the offset. */
export function browserClock(off) {
  if (!off || window.__clarityClockShift) return;
  window.__clarityClockShift = off;
  const Real = Date;
  window.Date = new Proxy(Real, {
    construct(t, a, nt) { return a.length ? Reflect.construct(t, a, nt) : Reflect.construct(t, [Real.now() + off], nt); },
    apply() { return new Real(Real.now() + off).toString(); },
    get(t, k) { return k === 'now' ? () => Real.now() + off : Reflect.get(t, k, t); },
  });
}

/** Moves this Node process's Date by the offset, once. */
function shiftNode(off) {
  if (!off || globalThis.__clarityRealDate) return;
  const Real = Date;
  globalThis.__clarityRealDate = Real;
  globalThis.Date = new Proxy(Real, {
    construct(t, a, nt) { return a.length ? Reflect.construct(t, a, nt) : Reflect.construct(t, [Real.now() + off], nt); },
    apply() { return new Real(Real.now() + off).toString(); },
    get(t, k) { return k === 'now' ? () => Real.now() + off : Reflect.get(t, k, t); },
  });
}

shiftNode(clockOffset());

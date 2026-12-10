// Cycle 33 (r2walk): shifts a process's clock by CLOCK_SHIFT_MS, for a walk's own stand-in only (never the app):
//   CLOCK_SHIFT_MS=<negative ms, under a day> POSTGREST_BIN=… node --import ../c33/clock-shift.mjs stack.mjs --snapshot …
// then the suite with the same CLOCK_SHIFT_MS (tests/coach/c31-clients.mjs moves its browsers' clocks with it). Only
// backwards: PostgREST checks a token's issue time on the real clock.
const OFF = Number(process.env.CLOCK_SHIFT_MS || 0);
if (OFF) {
  const RealDate = Date;
  class ShiftedDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(RealDate.now() + OFF); else super(...a); }
    static now() { return RealDate.now() + OFF; }
  }
  globalThis.Date = ShiftedDate;
}

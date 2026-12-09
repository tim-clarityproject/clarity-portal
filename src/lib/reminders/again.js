// B282 and B302 (NEXT.md 9 Dec 16:22 and 17:22, item 1): one rule for every reminder a coach can send now, invoices,
// agreements and anything later, as Stripe's Send reminder and DocuSign's Resend work.
//
// - A press sends the reminder drafted and waiting, else the stage owed today (its own day reached), else the first
//   stage at any time when none has gone yet; after that it resends the newest one sent, the same stage, never a later
//   (harsher) one before its own day, so a press never uses up a later reminder.
// - Within 24 hours of the last one sent, the page asks once, "You sent Chloe a reminder yesterday at 21:10. Send
//   another?", with Send another and Not now; the server checks the same, so another tab asks too.
// - A double press or two tabs send one email: each send claims its row first (064's sending_at pattern).
//
// Stages are numbers (3, 7, 14 for invoices; 3 and 7 for an agreement's sign_3 and sign_7). Rows carry
// { id, stage, sent_at, sending_at }.
// No imports: this file sits under money.js and coach/money.js, so it adds no edge to the build's shared parts (the
// time words of the 24-hour question live in coach/financeData.js's resendQuestion).

/** Within this long of the last reminder, Send a reminder now asks once before another goes. */
export const RESEND_ASK_MS = 24 * 60 * 60 * 1000;

/** The reminder sent most recently (by its sent_at), or null. */
export function lastReminderSent(reminders = []) {
  return (reminders || []).filter((r) => r?.sent_at).sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)))[0] || null;
}

/** The last reminder's sent_at when it went under 24 hours before `nowMs` (so Send asks first), else null. */
export function sentWithinADay(reminders = [], nowMs = Date.now()) {
  const last = lastReminderSent(reminders);
  if (!last) return null;
  const ago = Number(nowMs) - new Date(last.sent_at).getTime();
  return ago >= 0 && ago < RESEND_ASK_MS ? last.sent_at : null;
}

/**
 * What a press sends. `current`: the reminders still in play (a draft retired below a later stage left out); `all`:
 * every row, sent or drafted; `owed`: the stage owed today and not drafted yet (or null); `first`: the first stage.
 * { reminderId } | { draft: stage } | { resendId } | { none: true } (one may have gone: Send again, after a check).
 */
export function pressChoice({ current = [], all = current, owed = null, first }) {
  const waiting = current.filter((r) => !r.sent_at && !r.sending_at).sort((a, b) => Number(b.stage) - Number(a.stage))[0];
  if (waiting) return { reminderId: waiting.id };
  if (current.some((r) => !r.sent_at && r.sending_at)) return { none: true };
  if (owed) return { draft: owed };
  if (!(all || []).some((r) => Number.isFinite(Number(r?.stage)))) return { draft: first };
  const last = lastReminderSent(all);
  return last ? { resendId: last.id } : { none: true };
}

/** The latest stage whose day has come (`late` days in), later than any drafted; null for none. */
export function stageOwedOf(stages, late, drafted = []) {
  const top = Math.max(0, ...(drafted || []).map(Number).filter(Number.isFinite));
  const due = (stages || []).filter((d) => (Number(late) || 0) >= d && d > top);
  return due.length ? due.at(-1) : null;
}

/** The server's refusal words when a press inside the 24 hours hasn't said Send another (the page asks its question). */
export const RECENT_WORDS = 'You sent a reminder in the last 24 hours. Send another?';

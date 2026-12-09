import { supabase } from '../supabase';
import { cleanCode, cleanEmail } from './rules';

// Guest links (migration 035: any tool without an account, through a
// coach's link). The page reaches the guest's own rows only through 035's
// checked functions, exactly as they are written:
//
//   guest_open(p_token, p_email, p_code)
//     -> { ok: true, visit, tool, tool_label, coach_name, link_expires_at, confirmed }
//     -> { ok: false, error: 'invalid' | 'locked' | 'closed' | 'has_account', message }
//   guest_rows(p_visit, p_table)            -> [row…] (each with _from)
//   guest_save(p_visit, p_table, p_row)     -> the saved row
//   guest_delete_link_answers(p_visit)      -> how many rows went
//   guest_finish(p_visit)                   -> true
//   guest_email_confirm(p_visit, p_code)    -> { ok: true } | { ok: false, error, message }
// migration 046's: guest_open also answers earlier_hidden (the link's
// earlier answers show once the email is confirmed: Only you).
// migration 044's, the guest's choice of who sees their answers (for the
// link their visit came through):
//   guest_set_sharing(p_visit, p_shared)    -> { ok: true, shared_with_coach } | { ok: false, error: 'no_link' }
//   guest_sharing(p_visit)                  -> the same, read only
// and migration 042's, for the start page before the code is typed:
//   guest_link_info(p_token) -> { ok: true, tool, tool_label, coach_name, open } | { ok: false }
//
// The link is /guest/<token> (guest_link_create's link_path): 64
// characters, 0 to 9 and a to f. The code is 6 characters with no 0, O, 1,
// I or L. The visit key the database hands back is kept for this tab only
// (sessionStorage), never in the address.
//
// Until Tim has run 035 the functions aren't there: every call then fails
// calmly, with one line (guestError), and nothing is kept.

export * from './rules';

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/**
 * What the start page says before the code is typed: the tool and the
 * coach's first name. Null when it can't be asked (042 not run yet, no
 * connection, a link the database doesn't know): the page then says "your
 * coach", and opening the link still gives the real answer.
 */
export async function guestLinkInfo(token) {
  try {
    const info = await call('guest_link_info', { p_token: token });
    // coach_email and book_key (150): the coach's "Email clients see" (a closed link too, for a new one) and booking
    // page (an open link only).
    return info && info.ok ? {
      tool: info.tool,
      toolLabel: info.tool_label || '',
      coachName: (info.coach_name || '').trim(),
      open: info.open !== false,
      coachEmail: cleanEmail(info.coach_email),
      bookKey: /^[0-9a-f-]{36}$/i.test(String(info.book_key || '')) ? String(info.book_key).toLowerCase() : '',
    } : null;
  } catch {
    return null;
  }
}

export function guestOpen(token, email, code) {
  return call('guest_open', { p_token: token, p_email: email, p_code: cleanCode(code) });
}

export async function guestRows(visit, table = 'decisions') {
  const rows = await call('guest_rows', { p_visit: visit, p_table: table });
  return Array.isArray(rows) ? rows : [];
}

export function guestSave(visit, table, row) {
  return call('guest_save', { p_visit: visit, p_table: table, p_row: row });
}

/** One row of the guest's own (a plan's objective, Strategy, habit or link), by its key (035's guest_delete). */
export function guestDelete(visit, table, key) {
  return call('guest_delete', { p_visit: visit, p_table: table, p_key: key });
}

export function guestDeleteLinkAnswers(visit) {
  return call('guest_delete_link_answers', { p_visit: visit });
}

export function guestFinish(visit) {
  return call('guest_finish', { p_visit: visit });
}

// 035's own confirm-your-email step, used by 046 for a link chosen Only you.
export function guestEmailConfirm(visit, code) {
  return call('guest_email_confirm', { p_visit: visit, p_code: `${code || ''}`.replace(/\D/g, '').slice(0, 6) });
}

export function guestSetSharing(visit, shared) {
  return call('guest_set_sharing', { p_visit: visit, p_shared: Boolean(shared) });
}

export function guestSharing(visit) {
  return call('guest_sharing', { p_visit: visit });
}

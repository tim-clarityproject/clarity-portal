// A server route's errors in app_errors (full sweep item 3; migration 100): a handler that threw, or answered 500 or
// more, is recorded as kind 'server' with the route's address ("/api/coach-send"), the error's words scrubbed
// (src/lib/appErrors/scrub.js) and the role 'server' (the database sets it for the service key; the caller's role isn't
// known here, and no id of theirs is kept). Sent with the service key through app_error_report, so the database's own
// dedupe and limits apply. It never throws and gives up after RECORD_WAIT_MS, so a broken database can't hold a reply
// up for long; it runs only on an error's path. Off under node's test runner unless a test passes its own `send`.
import { createClient } from '@supabase/supabase-js';
import { cleanReport, errorWords, topFrame } from '../src/lib/appErrors/scrub.js';
import { supabaseOf } from './_coachEmails.js';

export const RECORD_WAIT_MS = 1500;

async function sendWithServiceKey(env, reports) {
  const { url } = supabaseOf(env);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !/^https?:\/\//.test(url)) return { ok: false };
  const server = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await server.rpc('app_error_report', { p_session: 'server-routes', p_guest: false, p_reports: reports });
  return { ok: !error };
}

/** The words for a thrown error, with where in the code it was. */
export function serverWords(error) {
  const frame = topFrame(error?.stack);
  const words = errorWords(error) || 'The route stopped';
  return frame ? `${words} (${frame})` : words;
}

/**
 * Records one server error: { route, message }. `send` replaces the database call (the tests). Never throws.
 */
export async function recordServerError(env = process.env, { route, message }, { send } = {}) {
  try {
    if (!send && process.env.NODE_TEST_CONTEXT) return false;
    const r = cleanReport({ kind: 'server', page: `/api/${String(route || 'unknown')}`, message, browser: 'Server' });
    if (!r) return false;
    const go = send ? send([{ ...r, count: 1 }]) : sendWithServiceKey(env || {}, [{ ...r, count: 1 }]);
    let timer;
    const answer = await Promise.race([go, new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false }), RECORD_WAIT_MS); })]);
    clearTimeout(timer);
    return Boolean(answer?.ok);
  } catch {
    return false;
  }
}

/**
 * Wraps a handler: a throw is recorded and thrown on as before; an answer of 500 or more is recorded once it's sent.
 * The reply itself is unchanged.
 */
export function watchRoute(name, fn, { send } = {}) {
  return async function watchedRoute(req, res, env) {
    let status = 0;
    const setStatus = typeof res?.status === 'function' ? res.status : null;
    if (setStatus) {
      res.status = function statusWatched(code) {
        status = Number(code) || status;
        return setStatus.call(this, code);
      };
    }
    const real = env === undefined ? process.env : env;
    let thrown = false;
    try {
      return await (env === undefined ? fn(req, res) : fn(req, res, env));
    } catch (error) {
      thrown = true;
      await recordServerError(real, { route: name, message: serverWords(error) }, { send });
      throw error;
    } finally {
      if (setStatus) res.status = setStatus;
      const code = status || Number(res?.statusCode) || 0;
      if (!thrown && code >= 500) {
        await recordServerError(real, { route: name, message: `The route answered ${code}` }, { send });
      }
    }
  };
}

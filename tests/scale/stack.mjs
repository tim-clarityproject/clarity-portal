// A local stand-in for Supabase, for the scale and speed check (Phase 6a
// scale check, 22 Nov). Nothing hosted is touched and nothing is sent.
//
//   node tests/scale/stack.mjs --snapshot <base-scale.tar> [--port 54400]
//
// One Node process:
//   - PGlite (Postgres in WASM, in memory) loaded from a snapshot made by
//     tests/scale/db.mjs, served on a local socket by @electric-sql/pglite-socket;
//   - the official PostgREST binary (path in POSTGREST_BIN, pinned v16.5 in
//     the README) over that socket, one connection, roles anon and
//     authenticated, so every request runs under the real row rules;
//   - a small stand-in for GoTrue (sign in by password for seeded people,
//     refresh, user, logout): its tokens say aal2 for coaches with an
//     authenticator turned on (053/054), aal1 for everyone else; and, since
//     cycle 7 (C54), an admin invite, a sign-up with its confirmation, the
//     link's verify, a password set and an authenticator set up for people
//     made that way, every email kept (GET /__auth_mail), never sent;
//   - one router on --port: /rest/v1 to PostgREST, /auth/v1 to the stand-in,
//     /functions/v1 and /storage/v1 answered here, never forwarded anywhere,
//     and /standin/v1 for two server steps the app's stand-ins can't write;
//   - POST /__sql (one statement, its rows) and /__exec (several, { ok: true }) for a suite's own set-up and checks.
//
// Every request through the router is counted (GET /__stats?since=<n>):
// path, status, milliseconds, bytes and rows returned. GET /__plan replays a
// GET with EXPLAIN ANALYZE as the same person (PostgREST's plan output).
//
// Dependencies live in tests/scale/package.json (npm install there), never
// in the app's package.json. The secret below is for this local stand-in only.
import { createServer, request as httpRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { JWT_SECRET, PASSWORD, signJwt, ANON_KEY } from './local-keys.mjs';
import { realNow } from '../clock-shift.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

export { JWT_SECRET, PASSWORD, signJwt, ANON_KEY };

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const snapshot = opt('snapshot');
const PORT = Number(opt('port', 54400));
const DB_PORT = PORT + 1;
const PGRST_PORT = PORT + 2;
const PGRST_BIN = process.env.POSTGREST_BIN || opt('postgrest');

if (!snapshot || !PGRST_BIN) {
  console.log('Usage: POSTGREST_BIN=<path> node tests/scale/stack.mjs --snapshot <file.tar> [--port 54400]');
  process.exit(2);
}

const t0 = Date.now();
const db = await PGlite.create({ loadDataDir: new Blob([readFileSync(snapshot)]), extensions: { pgcrypto, uuid_ossp, btree_gist, citext, pg_trgm } });
// The people who can sign in, read once before anything else uses the database.
const people = new Map();
{
  const r = await db.query(`
    select u.id, lower(u.email) as email, coalesce(c.role, '') as coach_role, u.created_at,
           (a.user_id is not null) as has_code, a.factor_id
      from auth.users u
      left join public.coaches c on c.user_id = u.id and c.active
      left join public.coach_authenticators a on a.user_id = u.id
     where u.email is not null`);
  for (const p of r.rows) people.set(p.email, p);
}
// The router's own statements (personOf, the sign-in stand-in's writes, /__sql and /__exec) share PGlite with
// PostgREST's one connection. PGlite runs one session, so a statement sent while PostgREST holds a transaction open ran
// inside it, as PostgREST's role (cycle 7's sweep: /__sql answered as `authenticated`, empty or refused, and 25P02 for
// the next request). `ownTurn` waits until PostgREST's queue is idle and outside a transaction, then holds the
// socket's queue (pglite-socket 0.2.20's QueryQueueManager: `processing` stops it taking messages) while the
// statement runs, and lets it carry on after. Before the socket starts, statements run straight away.
let socketQueue = null;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function ownTurn(fn) {
  if (!socketQueue) return fn();
  for (;;) {
    if (!socketQueue.processing && !db.isInTransaction()) { socketQueue.processing = true; break; }
    await pause(2);
  }
  try { return await fn(); } finally { socketQueue.processing = false; socketQueue.processQueue(); }
}
const ownQuery = (q, params) => ownTurn(() => db.query(q, params));
// Someone added after the stand-in started (a standing account seeded into a running stand-in, fix list 5's test
// partner): read from the database the first time they're asked for, then kept like the rest.
async function personOf(email) {
  const key = String(email || '').toLowerCase();
  if (people.has(key)) return people.get(key);
  if (!key) return undefined;
  const r = await ownQuery(`
    select u.id, lower(u.email) as email, coalesce(c.role, '') as coach_role, u.created_at,
           (a.user_id is not null) as has_code, a.factor_id
      from auth.users u
      left join public.coaches c on c.user_id = u.id and c.active
      left join public.coach_authenticators a on a.user_id = u.id
     where lower(u.email) = $1 limit 1`, [key]);
  if (r.rows[0]) people.set(key, r.rows[0]);
  return r.rows[0];
}
// The people already read, read again (their creation times), kept as the same entries so lookups by id still work.
async function rereadPeople() {
  if (!people.size) return;
  const r = await ownQuery(`select lower(u.email) as email, u.created_at from auth.users u where lower(u.email) = any($1)`, [[...people.keys()]]);
  for (const row of r.rows) { const p = people.get(row.email); if (p) p.created_at = row.created_at; }
}
const socket = new PGLiteSocketServer({ db, port: DB_PORT, host: '127.0.0.1', maxConnections: 1 });
await socket.start();
socketQueue = socket.queryQueue || null;
console.log(`database ready on ${DB_PORT} (${people.size} people, ${Date.now() - t0} ms)`);

const pgrst = spawn(PGRST_BIN, [], {
  env: {
    PATH: process.env.PATH,
    PGRST_DB_URI: `postgres://postgres@127.0.0.1:${DB_PORT}/postgres`,
    PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_DB_POOL: '1',
    PGRST_DB_CHANNEL_ENABLED: 'false',
    PGRST_DB_PLAN_ENABLED: 'true',
    PGRST_DB_PREPARED_STATEMENTS: 'false',
    PGRST_DB_CONFIG: 'false',
    PGRST_JWT_SECRET: JWT_SECRET,
    PGRST_SERVER_HOST: '127.0.0.1',
    PGRST_SERVER_PORT: String(PGRST_PORT),
    PGRST_LOG_LEVEL: 'error',
    PGRST_DB_MAX_ROWS: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
pgrst.stdout.on('data', (d) => { if (process.env.SCALE_DEBUG) process.stdout.write(`[postgrest] ${d}`); });
pgrst.stderr.on('data', (d) => process.stdout.write(`[postgrest] ${String(d).slice(0, 400)}`));
pgrst.on('exit', (code) => { console.log(`postgrest stopped (${code})`); });

// ---- the stand-in for GoTrue ----
const sessions = new Map(); // refresh token -> { email, aal, sid }
const isoOf = (v) => { if (!v) return null; const d = v instanceof Date ? v : new Date(String(v).replace(' ', 'T')); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
// People made on this stand-in by an invite or a sign-up (C54, cycle 7): their own password, metadata, confirmation and
// authenticator, kept in memory beside the database's auth.users row. Seeded people are answered exactly as before.
const made = new Map(); // user id -> { password, meta, invitedAt, confirmedAt, createdAt, factors: [{ id, status }] }
const emailChanges = new Map(); // user id -> { new_email, email_change_sent_at }: a change asked for, never confirmed
const withEmailChange = (p) => ({ ...userFor(p), ...(emailChanges.get(p.id) || {}) });
function userFor(p) {
  const own = made.get(p.id);
  const seededFactor = p.has_code ? [{ id: p.factor_id || randomUUID(), friendly_name: 'Authenticator', factor_type: 'totp', status: 'verified', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' }] : [];
  const ownFactors = (own?.factors || []).map((f) => ({ id: f.id, friendly_name: 'The Clarity Portal', factor_type: 'totp', status: f.status, created_at: f.at, updated_at: f.at }));
  const factors = [...seededFactor, ...ownFactors];
  if (!own) {
    return { id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, email_confirmed_at: '2026-01-01T00:00:00Z', confirmed_at: '2026-01-01T00:00:00Z',
      phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors,
      // The account's own creation time, as GoTrue gives it (the hotfix of 8 Dec: an account made before go-live is never
      // "being prepared", read from the session's user), so a seeded brand-new client is new and a seeded old one is old.
      created_at: isoOf(p.created_at) || '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', last_sign_in_at: new Date().toISOString(), is_anonymous: false };
  }
  return { id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, email_confirmed_at: own.confirmedAt, confirmed_at: own.confirmedAt,
    ...(own.invitedAt ? { invited_at: own.invitedAt } : {}), phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: own.meta,
    identities: [{ id: p.id, user_id: p.id, identity_id: p.id, provider: 'email', identity_data: { email: p.email, sub: p.id }, created_at: own.createdAt, updated_at: own.createdAt }],
    factors, created_at: own.createdAt, updated_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), is_anonymous: false };
}
// The emails the sign-in service would have sent (an invite, a sign-up's confirmation): never sent, kept here for a
// walk to read and open (GET /__auth_mail), and written to STANDIN_AUTH_MAIL when it is set.
const authMail = [];
const linkTokens = new Map(); // token_hash -> { email, type }
function keepMail(kind, email, link, meta = {}) {
  const mail = { at: new Date().toISOString(), kind, to: email, link, ...meta };
  authMail.push(mail);
  if (process.env.STANDIN_AUTH_MAIL) {
    try { writeFileSync(process.env.STANDIN_AUTH_MAIL, JSON.stringify(authMail, null, 2)); } catch { /* the list above still has it */ }
  }
  console.log(`[gotrue stand-in] ${kind} email to ${email} kept (not sent)`);
}
const tokenFor = (email, type) => { const t = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '').slice(0, 24); linkTokens.set(t, { email, type }); return t; };
async function makeUser(email, meta, { invited }) {
  const now = new Date().toISOString();
  const r = await ownQuery(`insert into auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, invited_at, created_at, updated_at, is_anonymous)
    values (gen_random_uuid(), 'authenticated', 'authenticated', $1, $2::jsonb, '{"provider":"email","providers":["email"]}'::jsonb, $3, now(), now(), false) returning id`,
  [email, JSON.stringify(meta || {}), invited ? now : null]);
  const id = r.rows[0].id;
  made.set(id, { password: null, meta: meta || {}, invitedAt: invited ? now : null, confirmedAt: null, createdAt: now, factors: [] });
  people.delete(email);
  return personOf(email);
}
const linkOrigin = (redirect, fallback) => { try { return new URL(redirect).origin; } catch { return fallback; } };
export function sessionFor(p, aal = p.has_code ? 'aal2' : 'aal1', sid = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  // iat on the machine's real clock and exp a day after the later of the two: PostgREST checks both against the real
  // clock, the page reads expires_at on its own (moved) clock, when a suite runs in the set week (tests/clock-shift.mjs
  // moves this process's Date; the sign-in time in amr stays on the database's clock).
  const real = Math.floor(realNow() / 1000);
  const latest = Math.max(real, now);
  const amr = [{ method: 'password', timestamp: now }];
  if (aal === 'aal2') amr.push({ method: 'totp', timestamp: now });
  const access = signJwt({ sub: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, aal, amr, session_id: sid, iat: real, exp: latest + 86400, is_anonymous: false, app_metadata: { provider: 'email' }, user_metadata: {} });
  const refresh = `rt-${randomUUID()}`;
  sessions.set(refresh, { email: p.email, aal, sid });
  return { access_token: access, token_type: 'bearer', expires_in: 86400, expires_at: now + 86400, refresh_token: refresh, user: userFor(p) };
}
function claimsOf(req) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  try { return JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()); } catch { return null; }
}
async function readBody(req) { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); }
function send(res, status, obj, headers = {}) {
  const body = obj === null ? '' : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(body);
  return Buffer.byteLength(body);
}
async function gotrue(req, res, path, url) {
  if (path === '/health' || path === '/settings') return send(res, 200, path === '/settings' ? { external: { email: true }, disable_signup: true, mailer_autoconfirm: false } : { name: 'scale-local' });
  if (path === '/token' && req.method === 'POST') {
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const p = await personOf(body.email);
      const own = p && made.get(p.id);
      const right = own ? Boolean(own.password) && body.password === own.password : body.password === PASSWORD;
      if (!p || !right) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' });
      if (own && !own.confirmedAt) return send(res, 400, { error: 'invalid_grant', error_description: 'Email not confirmed', code: 'email_not_confirmed' });
      return send(res, 200, sessionFor(p, 'aal1'));
    }
    if (grant === 'refresh_token') {
      const s = sessions.get(body.refresh_token);
      if (!s) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token', code: 'refresh_token_not_found' });
      sessions.delete(body.refresh_token);
      return send(res, 200, sessionFor(await personOf(s.email), s.aal, s.sid));
    }
    return send(res, 400, { error: 'unsupported_grant_type' });
  }
  // B218 (cycle 24): the server's key reads one person's sign-in email, as Supabase's admin getUserById does (the
  // workshop email's Reply-To falls back to the coach's sign-in email when "Email clients see" is empty).
  const adminUser = /^\/admin\/users\/([0-9a-f-]{36})$/.exec(path);
  if (adminUser && req.method === 'GET') {
    if (claimsOf(req)?.role !== 'service_role') return send(res, 403, { code: 'not_admin', msg: 'User not allowed' });
    const r = await ownQuery('select u.id, lower(u.email) as email from auth.users u where u.id = $1', [adminUser[1]]);
    const u = r.rows[0];
    return u ? send(res, 200, { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' }) : send(res, 404, { code: 'user_not_found', msg: 'User not found' });
  }
  // The authenticator's challenge and code (053, 054): a coach with an
  // authenticator turned on gives any six-digit code and the sign-in becomes
  // aal2, as Supabase's own verify does. The suites' standing coaches use it
  // through tests/signin/aal2.mjs (tests/target.mjs gives them a stand-in key).
  const mfa = /^\/factors\/([^/]+)\/(challenge|verify)$/.exec(path);
  if (mfa && req.method === 'POST') {
    const c = claimsOf(req);
    const p = c && [...people.values()].find((x) => x.id === c.sub);
    const ownFactor = p && made.get(p.id)?.factors.find((f) => f.id === mfa[1]);
    if (!p || (!p.has_code && !ownFactor)) return send(res, 422, { code: 'mfa_factor_not_found', msg: 'no authenticator' });
    if (mfa[2] === 'challenge') return send(res, 200, { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    const body = JSON.parse(String(await readBody(req)) || '{}');
    if (!/^\d{6}$/.test(String(body.code || ''))) return send(res, 422, { code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
    if (ownFactor) ownFactor.status = 'verified';
    return send(res, 200, sessionFor(p, 'aal2', c.session_id));
  }
  // Setting up an authenticator (C54's new coach, cycle 7): enrol makes an unverified factor, any six digits then
  // verify it (above), and unenrol takes it off. Only for people made on this stand-in.
  if (path === '/factors' && req.method === 'POST') {
    const c = claimsOf(req);
    const p = c && [...people.values()].find((x) => x.id === c.sub);
    const own = p && made.get(p.id);
    if (!own) return send(res, 422, { code: 'mfa_enroll_not_enabled', msg: 'not in the local stand-in for seeded people' });
    const id = randomUUID();
    const secret = 'JBSWY3DPEHPK3PXP' + id.replace(/-/g, '').slice(0, 16).toUpperCase().replace(/[^A-Z2-7]/g, 'A');
    const uri = `otpauth://totp/The%20Clarity%20Portal:${encodeURIComponent(p.email)}?secret=${secret}&issuer=The%20Clarity%20Portal`;
    own.factors.push({ id, status: 'unverified', at: new Date().toISOString() });
    const qr = `data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="white"/><rect x="20" y="20" width="120" height="120" fill="black"/></svg>`;
    return send(res, 200, { id, type: 'totp', friendly_name: 'The Clarity Portal', totp: { qr_code: qr, secret, uri } });
  }
  const unenrol = /^\/factors\/([^/]+)$/.exec(path);
  if (unenrol && req.method === 'DELETE') {
    const c = claimsOf(req);
    const own = c && made.get(c.sub);
    if (own) own.factors = own.factors.filter((f) => f.id !== unenrol[1]);
    return send(res, 200, { id: unenrol[1] });
  }
  // An invite (C54, cycle 7): the server's admin.inviteUserByEmail, with the service role only. The person is made
  // in auth.users (the profile trigger runs as on Supabase) and the email is kept, never sent: its link is the
  // invite template's own form, <site>/auth/invite?token_hash=…&type=invite (src/lib/email/template.js tokenLink).
  if (path === '/invite' && req.method === 'POST') {
    const c = claimsOf(req);
    if (c?.role !== 'service_role') return send(res, 401, { code: 401, error_code: 'not_admin', msg: 'User not allowed' });
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { code: 400, error_code: 'validation_failed', msg: 'Unable to validate email address: invalid format' });
    const already = await personOf(email);
    // As GoTrue: an invited person who hasn't confirmed yet is sent the invite again (B140's Send the invite again);
    // anyone else already there is refused.
    const again = already && made.get(already.id);
    if (already && !(again && again.invitedAt && !again.confirmedAt)) return send(res, 422, { code: 422, error_code: 'email_exists', msg: 'A user with this email address has already been registered' });
    const p = already || await makeUser(email, body.data || {}, { invited: true });
    // {{ .SiteURL }} is the project's own Site URL on Supabase: here STANDIN_SITE_URL (the app this stand-in serves).
    const site = process.env.STANDIN_SITE_URL || linkOrigin(url.searchParams.get('redirect_to'), 'http://localhost');
    const inviteToken = tokenFor(email, 'invite');
    // As GoTrue: the invite's {{ .TokenHash }} is kept in auth.users.confirmation_token until the link is used (162's
    // invite_preview reads it; B224, cycle 25). A second invite replaces the first one's token, as Supabase's does.
    for (const [t, v] of linkTokens) if (v.email === email && v.type === 'invite' && t !== inviteToken) linkTokens.delete(t);
    await ownQuery('update auth.users set confirmation_token = $1, confirmation_sent_at = now() where id = $2', [inviteToken, p.id]);
    keepMail('invite', email, `${site}/auth/invite?token_hash=${inviteToken}&type=invite`, { firstName: body.data?.first_name || '' });
    return send(res, 200, userFor(p));
  }
  // A sign-up (a client's invite to Create your account, a guest's account; cycle 7): confirmation is on, as on live,
  // so it answers the new person with no session and keeps the confirmation email ({{ .RedirectTo }}?token_hash=…&type=email).
  // An email that already has an account answers as Supabase does: a person with no identities.
  if (path === '/signup' && req.method === 'POST') {
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { code: 400, error_code: 'email_address_invalid', msg: 'Email address is invalid' });
    if (String(body.password || '').length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
    const already = await personOf(email);
    if (already) return send(res, 200, { ...userFor(already), identities: [] });
    const p = await makeUser(email, body.data || {}, { invited: false });
    made.get(p.id).password = String(body.password);
    const back = url.searchParams.get('redirect_to') || 'http://localhost/auth/confirmed';
    keepMail('confirm_signup', email, `${back}${back.includes('?') ? '&' : '?'}token_hash=${tokenFor(email, 'email')}&type=email`, { firstName: body.data?.first_name || '' });
    return send(res, 200, userFor(p));
  }
  // A link's one-time token handed in (verifyOtp with token_hash): spent once, the email confirmed, a session given.
  if (path === '/verify' && req.method === 'POST') {
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const t = linkTokens.get(String(body.token_hash || ''));
    const sameKind = t && (t.type === body.type || (t.type === 'email' && body.type === 'signup'));
    if (!sameKind) return send(res, 403, { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' });
    linkTokens.delete(String(body.token_hash));
    const p = await personOf(t.email);
    const own = p && made.get(p.id);
    if (!p) return send(res, 403, { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' });
    if (own && !own.confirmedAt) {
      own.confirmedAt = new Date().toISOString();
      await ownQuery('update auth.users set email_confirmed_at = now(), confirmation_token = null where id = $1', [p.id]);
    }
    return send(res, 200, sessionFor(p, 'aal1'));
  }
  // The signed-in person's own change: a password (the invite's Set my password) and metadata (the terms record).
  if (path === '/user' && req.method === 'PUT') {
    const c = claimsOf(req);
    const p = c && [...people.values()].find((x) => x.id === c.sub);
    if (!p) return send(res, 401, { code: 401, msg: 'not signed in' });
    const body = JSON.parse(String(await readBody(req)) || '{}');
    let own = made.get(p.id);
    if (!own) { own = { password: null, meta: {}, invitedAt: null, confirmedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', factors: [], seeded: true }; }
    if (body.password !== undefined) {
      if (String(body.password).length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
      // A seeded person keeps the shared stand-in password (suites sign in with it); a made one keeps their own.
      if (!own.seeded) own.password = String(body.password);
    }
    if (body.data && typeof body.data === 'object') {
      own.meta = { ...own.meta, ...body.data };
      await ownQuery('update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, \'{}\'::jsonb) || $2::jsonb where id = $1', [p.id, JSON.stringify(body.data)]);
    }
    // An email change (My Account › Email, Profile's Save my new email): kept as pending, as Supabase does with secure
    // email change on, so the page can say "Check your email" (sweep cycle 25, B274). Nothing is sent; the address on
    // the account stays the old one until a link is opened, which the stand-in never does.
    if (typeof body.email === 'string' && body.email.trim() && body.email.trim().toLowerCase() !== String(p.email || '').toLowerCase()) {
      emailChanges.set(p.id, { new_email: body.email.trim().toLowerCase(), email_change_sent_at: new Date().toISOString() });
    }
    if (!own.seeded) made.set(p.id, own);
    return send(res, 200, withEmailChange(p));
  }
  if (path === '/user') {
    const c = claimsOf(req);
    const p = c && [...people.values()].find((x) => x.id === c.sub);
    if (!p) return send(res, 401, { code: 401, msg: 'not signed in' });
    return send(res, 200, withEmailChange(p));
  }
  if (path === '/logout') { res.writeHead(204); res.end(); return 0; }
  // An already-signed-in coach (aal2) never needs these; answered, never sent anywhere.
  return send(res, 404, { code: 404, msg: `not in the local stand-in: ${path}` });
}

// ---- the stand-in's own answers for two server steps (Polish 1, FX4: P14, P15) ----
// Off the live site the app answers its server's asks with stand-ins (src/lib/agreements/asks.js), which write nothing.
// Two need the database to follow the flow locally: a quote sent (its Q- number and status in agreement_quotes, the
// server's alone under 065's guard) and a refund or credit (its credit note). POST /standin/v1/quote-sent and
// /standin/v1/credit-note, with the coach's own sign-in: the row is read as them first (their row rules), then written
// as the server would, through PostgREST with a service role token. Only on this local stand-in.
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
function rest(method, path, body, token) {
  return new Promise((resolveP) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', Prefer: 'return=representation' };
    const up = httpRequest({ host: '127.0.0.1', port: PGRST_PORT, method, path, headers }, (r) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => { let json = null; try { json = JSON.parse(String(Buffer.concat(chunks))); } catch { json = null; } resolveP({ status: r.statusCode, json }); });
    });
    up.on('error', () => resolveP({ status: 502, json: null }));
    up.end(data);
  });
}
const dayPlus = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
// The stand-in's file store (B266): { 'bucket/path': { bytes, type } }, kept while the stand-in runs.
const FILES = new Map();
const BUCKETS = ['coach-files', 'client-files'];
/** Who the token is, checked against this stand-in's own secret: 'service', a person's id, or null. */
function storageCaller(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const c = claimsOf(req);
  if (!c || signJwt(c) !== tok) return null;
  if (c.role === 'service_role') return 'service';
  return c.role === 'authenticated' && c.sub ? c.sub : null;
}
async function storageStandIn(req, res, url) {
  const who = storageCaller(req);
  if (!who) return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'invalid signature' });
  const rest = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length)).replace(/^(authenticated|public)\//, '');
  const [bucket, ...parts] = rest.split('/');
  const path = parts.join('/');
  if (!BUCKETS.includes(bucket)) return send(res, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
  const mayTouch = (p) => who === 'service' || (p.split('/')[0] === who && !p.includes('..'));
  if (req.method === 'DELETE') {
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const gone = (Array.isArray(body.prefixes) ? body.prefixes : []).filter((p) => typeof p === 'string' && mayTouch(p) && FILES.delete(`${bucket}/${p}`));
    return send(res, 200, gone.map((name) => ({ name, bucket_id: bucket })));
  }
  if (!path) return send(res, 400, { statusCode: '400', error: 'Bad request', message: 'no path' });
  if (!mayTouch(path)) return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
  if (req.method === 'GET' || req.method === 'HEAD') {
    const f = FILES.get(`${bucket}/${path}`);
    if (!f) return send(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': f.bytes.length });
    res.end(req.method === 'HEAD' ? undefined : f.bytes);
    return f.bytes.length;
  }
  if (req.method === 'POST' || req.method === 'PUT') {
    const raw = await readBody(req);
    const key = `${bucket}/${path}`;
    if (req.method === 'POST' && FILES.has(key) && req.headers['x-upsert'] !== 'true') return send(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    let bytes = raw;
    let type = String(req.headers['content-type'] || 'application/octet-stream');
    if (/^multipart\/form-data/i.test(type)) {
      // A browser's upload (a Blob or File): the form's file part.
      const form = await new Request('http://local/', { method: 'POST', headers: { 'content-type': type }, body: raw }).formData();
      const file = [...form.values()].find((v) => typeof v === 'object' && v && 'arrayBuffer' in v);
      if (!file) return send(res, 400, { statusCode: '400', error: 'Bad request', message: 'no file' });
      bytes = Buffer.from(await file.arrayBuffer());
      type = file.type || 'application/octet-stream';
    }
    FILES.set(key, { bytes, type });
    return send(res, 200, { Key: key, Id: randomUUID() });
  }
  return send(res, 405, { message: 'not in the local stand-in' });
}

/** B492: the version just signed (sign_agreement_v2's p_version, or link_sign's answer), followed by the server's own code. */
async function followSignedHere(path, body, answer) {
  let version = null;
  try { if (/sign_agreement_v2$/.test(path)) version = JSON.parse(String(body || '{}')).p_version; } catch { /* none */ }
  try { if (!version) { const a = JSON.parse(String(answer || '{}')); version = (Array.isArray(a) ? a[0] : a)?.version_id || null; } } catch { /* none */ }
  if (!version) return;
  const { createClient } = await import('@supabase/supabase-js');
  const { followSigned } = await import('../../api/_signedEngagement.js');
  const server = createClient(`http://127.0.0.1:${PORT}`, SERVICE, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { 'x-standin-job': '1' } } });
  await followSigned(server, version);
}

async function standIn(req, res, path) {
  // 186 (NEXT.md 9 Dec 17:55): the emails after Save on a straight-in tool, through the server's own code
  // (api/_toolReturn.js) with the server's key, as the live route asks; nobody is signed in, as on the live route. Each
  // email is written to STANDIN_SENT (tests/guests/tool-return-standin.mjs), never sent.
  if (path === '/tool-return') {
    const { toolReturnOnStandIn } = await import('../guests/tool-return-standin.mjs');
    const body = JSON.parse(String(await readBody(req)) || '{}');
    const out = await toolReturnOnStandIn({ base: `http://127.0.0.1:${PORT}`, serviceKey: SERVICE, body, origin: req.headers.origin || '' });
    return send(res, out.status, out.body);
  }
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const c = claimsOf(req);
  if (!c?.sub || c.role !== 'authenticated') return send(res, 401, { ok: false, message: 'Sign in again to carry on.' });
  const body = JSON.parse(String(await readBody(req)) || '{}');
  // CM: "Email it to Sam" through the server's own code (coach-send.js's toolLinkSend) as the signed-in coach, the
  // email written to STANDIN_SENT (tests/coach/tool-email-standin.mjs), never sent.
  if (path === '/tool-email') {
    const { toolEmailOnStandIn } = await import('../coach/tool-email-standin.mjs');
    return send(res, 200, await toolEmailOnStandIn({ base: `http://127.0.0.1:${PORT}`, token: tok, sub: c.sub, body, origin: req.headers.origin || '' }));
  }
  // B202 (cycle 24): Offer times by email through the server's own code (coach-send.js's offerTimesSend), written to STANDIN_SENT.
  if (path === '/offer-email') {
    const { offerEmailOnStandIn } = await import('../coach/tool-email-standin.mjs');
    return send(res, 200, await offerEmailOnStandIn({ base: `http://127.0.0.1:${PORT}`, token: tok, sub: c.sub, email: c.email || null, body, origin: req.headers.origin || '' }));
  }
  // Follow-up 17, item 3: an invoice drafted from an engagement goes through the real server code (coach-billing.js),
  // with Stripe and the email stood in (tests/coach/billing-standin.mjs), so its rows are the server's own.
  // B55 (cycle 6): the nightly round's overdue reminders, drafted on demand for a suite (the scheduler's job, never a page).
  if (path === '/scheduled') {
    const { scheduledOnStandIn } = await import('../coach/billing-standin.mjs');
    return send(res, 200, { ok: true, ...(await scheduledOnStandIn({ base: `http://127.0.0.1:${PORT}`, serviceKey: SERVICE, reminders: body.reminders === true })) });
  }
  if (path === '/billing') {
    const { billingOnStandIn } = await import('../coach/billing-standin.mjs');
    const answer = await billingOnStandIn({ base: `http://127.0.0.1:${PORT}`, serviceKey: SERVICE, sub: c.sub, body });
    return send(res, 200, answer);
  }
  // Refund, told (7 Dec): the client's credit notes and their PDFs (My Account › Invoices) through the server's own code
  // (agreement-settle.js's clientMoneyApi), their invoices read as the client (my_invoices), the rest with the server's key.
  if (path === '/settle') {
    const { createClient } = await import('@supabase/supabase-js');
    const { clientMoneyApi, myInvoiceIds } = await import('../../api/_routes/agreement-settle.js');
    const base = `http://127.0.0.1:${PORT}`;
    const asCaller = createClient(base, tok, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${tok}` } } });
    const server = createClient(base, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    try {
      const ids = await myInvoiceIds(asCaller);
      const m = clientMoneyApi({ server });
      // The invoice's own PDF too (cycle 4, B25: a lowered invoice's credit notes and amount due on it).
      const out = body.kind === 'credit_notes' ? await m.creditNotes(ids) : body.kind === 'credit_note_pdf' ? await m.creditNotePdf(ids, String(body.creditNoteId || ''))
        : body.kind === 'invoice_pdf' ? await m.invoicePdf(ids, String(body.invoiceId || '')) : null;
      return send(res, out ? 200 : 404, out ? { ok: true, ...out } : { ok: false, message: 'not in the local stand-in' });
    } catch (e) {
      return send(res, 200, { ok: false, message: e?.calm ? e.message : 'That didn’t work. Try again in a moment.' });
    }
  }
  const id = String(body.quoteId || body.invoiceId || body.agreementId || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { ok: false, message: 'That isn’t here.' });
  // B174 (cycle 25): Withdraw, as api/_routes/coach-agreements.js's withdraw: only the coach's own agreement out to sign
  // and unsigned; cancelled, claimed on its status; an open quote withdrawn; the reminders still drafted dropped.
  if (path === '/withdraw') {
    const mine = await rest('GET', `/agreements?id=eq.${id}&select=id,status,current_version`, undefined, tok);
    const a = mine.json?.[0];
    if (!a) return send(res, 403, { ok: false, message: 'That isn’t yours to change.' });
    if (a.status === 'cancelled') return send(res, 200, { ok: true, already: true });
    const vs = await rest('GET', `/agreement_versions?agreement_id=eq.${id}&version=eq.${a.current_version}&select=id,status,client_signed_at`, undefined, SERVICE);
    const v = vs.json?.[0];
    if (a.status !== 'sent' || !v || v.status !== 'sent' || v.client_signed_at) return send(res, 409, { ok: false, calm: true, message: 'Only an agreement waiting to be signed can be withdrawn.' });
    const up = await rest('PATCH', `/agreements?id=eq.${id}&status=eq.sent`, { status: 'cancelled', updated_at: new Date().toISOString() }, SERVICE);
    if (!(Array.isArray(up.json) && up.json.length)) return send(res, 200, { ok: true, already: true });
    await rest('PATCH', `/agreement_quotes?agreement_id=eq.${id}&status=in.(draft,sent)`, { status: 'withdrawn' }, SERVICE);
    await rest('DELETE', `/agreement_reminders?version_id=eq.${v.id}&sent_at=is.null&sending_at=is.null`, undefined, SERVICE);
    return send(res, 200, { ok: true, withdrawn: true });
  }
  if (path === '/pause' || path === '/extend' || path === '/end-early' || path === '/cancel-early-end' || path === '/cancel-pause' || path === '/end-pause') {
    // The changes to a running agreement, written as api/_routes/coach-agreements.js writes them (its pause, extend and
    // endEarly), so a pause can be followed on the dev server (the Stage D UI tester's fault 2): the same refusals, the
    // same columns, no email and no session touched.
    const mine = await rest('GET', `/agreements?id=eq.${id}&select=id,status,current_version,ends_on,ending_on,ending_by,paused_from,paused_to,profile_id`, undefined, tok);
    const a = mine.json?.[0];
    if (!a) return send(res, 403, { ok: false, message: 'That agreement isn’t yours.' });
    if (a.status !== 'signed') return send(res, 409, { ok: false, message: 'Only a signed agreement can be changed this way.', calm: true });
    const vs = await rest('GET', `/agreement_versions?agreement_id=eq.${id}&version=eq.${a.current_version}&select=terms`, undefined, tok);
    const end = a.ends_on || (a.ending_on && !a.ending_by ? a.ending_on : null) || vs.json?.[0]?.terms?.endsOn || null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    const { pauseMove, pauseProblem, pauseUndo, endEarlyPlan, PAUSED_ALREADY, EARLY_END_SET, NO_EARLY_END, NO_PAUSE } = await import('../../src/lib/agreements/endDate.js');
    let patch;
    let answer;
    let endClaim = '';
    if (path === '/pause') {
      if (!end) return send(res, 409, { ok: false, message: 'This agreement has no end date to move.', calm: true });
      // As the server's pause: an agreement that doesn't allow pausing, one ending early, a pause longer than the
      // screens offer and a second pause are refused (pauseProblem; the claim below takes one only while none is kept).
      if (vs.json?.[0]?.terms?.pausing === false) return send(res, 409, { ok: false, message: 'This agreement doesn’t allow pausing.', calm: true });
      const stop = pauseProblem({ from: body.from, to: body.to, today, end, paused: a.paused_from ? { from: a.paused_from, to: a.paused_to || null } : null, earlyEnd: a.ending_by ? a.ending_on : null });
      if (stop) return send(res, 409, { ok: false, message: stop, calm: true });
      const moved = pauseMove(end, body.from, body.to);
      patch = { paused_from: body.from, paused_to: body.to, ends_on: moved.end };
      answer = { endsOn: moved.end, emailed: false };
    } else if (path === '/cancel-pause' || path === '/end-pause') {
      // As the server's changePause (Tim, 30 Nov): pauseUndo decides, claimed on the pause's own days.
      const undo = pauseUndo({ how: path === '/cancel-pause' ? 'cancel' : 'today', paused: a.paused_from && a.paused_to ? { from: a.paused_from, to: a.paused_to } : null,
        today, end, signedEnd: vs.json?.[0]?.terms?.endsOn || null, earlyEnd: a.ending_by ? a.ending_on : null });
      if (!undo.ok) return send(res, 409, { ok: false, message: undo.line, calm: true });
      patch = { ...(undo.clear ? { paused_from: null, paused_to: null } : { paused_to: undo.to }), ...(undo.end ? { ends_on: undo.end } : {}) };
      answer = { endsOn: undo.end || null, pausedTo: undo.clear ? null : undo.to, cleared: undo.clear, emailed: false };
    } else if (path === '/cancel-early-end') {
      // As the server's cancelEarlyEnd (Stage E, item 16): only while an early end is kept, claimed on its own values.
      if (!(a.ending_on && a.ending_by)) return send(res, 409, { ok: false, message: NO_EARLY_END, calm: true });
      patch = { ending_on: null, ending_by: null };
      const back = a.ends_on || vs.json?.[0]?.terms?.endsOn || null;
      answer = { endsOn: back, emailed: false };
    } else if (path === '/extend') {
      if (a.ending_on && a.ending_by) return send(res, 409, { ok: false, message: EARLY_END_SET, calm: true });
      if (end && !(body.endsOn > end)) return send(res, 409, { ok: false, message: 'Choose an end date after the current one.', calm: true });
      patch = { ends_on: body.endsOn };
      answer = { endsOn: body.endsOn, emailed: false };
    } else {
      // As the server's endEarly (C15): while a pause waits, ending early cancels it in the same step (endEarlyPlan).
      const plan = endEarlyPlan({ on: body.endsOn, today, end, earlyEnd: a.ending_by ? a.ending_on : null,
        paused: a.paused_from && a.paused_to ? { from: a.paused_from, to: a.paused_to } : null, signedEnd: vs.json?.[0]?.terms?.endsOn || null });
      if (!plan.ok) return send(res, 409, { ok: false, message: plan.line, calm: true });
      patch = { ...plan.patch, ending_by: body.by === 'coach' ? 'coach' : 'client' };
      answer = { endingOn: body.endsOn, pauseCancelled: plan.cancelsPause, endsOn: plan.end || null, emailed: false };
      if (plan.cancelsPause) endClaim = `&paused_from=eq.${a.paused_from}&paused_to=eq.${a.paused_to}`;
    }
    const claim = path === '/pause' ? '&paused_from=is.null'
      : path === '/cancel-early-end' ? `&ending_on=eq.${a.ending_on}&ending_by=eq.${a.ending_by}`
        : path === '/cancel-pause' || path === '/end-pause' ? `&paused_from=eq.${a.paused_from}&paused_to=eq.${a.paused_to}` : endClaim;
    const up = await rest('PATCH', `/agreements?id=eq.${id}${claim}`, patch, SERVICE);
    if (up.status >= 300) return send(res, 409, { ok: false, message: 'That change wasn’t kept on the stand-in.' });
    if (path === '/cancel-early-end' && !(Array.isArray(up.json) && up.json.length)) return send(res, 409, { ok: false, message: NO_EARLY_END, calm: true });
    if ((path === '/cancel-pause' || path === '/end-pause') && !(Array.isArray(up.json) && up.json.length)) return send(res, 409, { ok: false, message: NO_PAUSE, calm: true });
    if (endClaim && !(Array.isArray(up.json) && up.json.length)) return send(res, 409, { ok: false, message: NO_PAUSE, calm: true });
    if (path === '/pause' && !(Array.isArray(up.json) && up.json.length)) {
      return send(res, 409, { ok: false, message: PAUSED_ALREADY, calm: true });
    }
    // B391 (cycle 32): the server's end-early and Keep-as-a-client emails, made by the same functions through the one
    // template and written to STANDIN_SENT, never sent: End early tells the client (so the close page knows they were
    // told), and Keep as a client tells them the early end is cancelled only when "Let … know" stayed ticked.
    // B555 (cycle 40): Extend, and Cancel the early end (not from Keep as a client), send the server's extendedEmail
    // ("Your coaching now runs to …") on the live site, so the stand-in keeps it too and says it went.
    const extendMail = path === '/extend' ? body.endsOn : path === '/cancel-early-end' && body.keep !== true ? answer.endsOn : null;
    if (process.env.STANDIN_SENT && (path === '/end-early' || extendMail || (path === '/cancel-early-end' && body.keep === true && body.tell === true))) {
      const [p] = (await rest('GET', `/client_profiles?id=eq.${a.profile_id}&select=name,email`, undefined, SERVICE)).json || [];
      const [me] = (await rest('GET', `/coaches?user_id=eq.${c.sub}&select=display_first_name`, undefined, SERVICE)).json || [];
      if (p?.email) {
        const { endingEmail, earlyEndCancelledEmail, extendedEmail } = await import('../../src/lib/email/agreementEmails.js');
        const { renderEmail } = await import('../../src/lib/email/template.js');
        const { dayKeyWords } = await import('../../src/lib/time/index.js');
        const first = String(p.name || '').trim().split(/\s+/)[0] || '';
        const doc = extendMail ? extendedEmail({ firstName: first, coachFirst: me?.display_first_name || '', endWords: dayKeyWords(extendMail, { year: true }) })
          : path === '/end-early'
          ? endingEmail({ firstName: first, coachFirst: me?.display_first_name || '', endWords: dayKeyWords(body.endsOn, { year: true }), by: body.by === 'coach' ? 'coach' : 'client' })
          : earlyEndCancelledEmail({ firstName: first, coachFirst: me?.display_first_name || '', endWords: dayKeyWords(a.ending_on, { year: true }) });
        const { subject, text } = renderEmail(doc);
        let sent = [];
        try { sent = JSON.parse(readFileSync(process.env.STANDIN_SENT, 'utf8')); } catch { /* a first email */ }
        writeFileSync(process.env.STANDIN_SENT, JSON.stringify([...sent, { kind: extendMail ? 'extended' : path === '/end-early' ? 'early_end' : 'early_end_cancelled', to: p.email, ...(extendMail ? { endsOn: extendMail } : {}), subject,
          words: doc.blocks.map((x) => x.text || '').filter(Boolean), text, at: new Date().toISOString() }], null, 1));
        answer = { ...answer, emailed: true };
      }
    }
    return send(res, 200, { ok: true, ...answer });
  }
  if (path === '/quote-sent') {
    const mine = await rest('GET', `/agreement_quotes?id=eq.${id}&select=id,status,valid_days`, undefined, tok);
    const q = mine.json?.[0];
    if (!q) return send(res, 403, { ok: false, message: 'That quote isn’t yours.' });
    const n = await rest('POST', '/rpc/quote_take_number', { p_quote: id }, SERVICE);
    const sentAt = new Date().toISOString();
    const validUntil = dayPlus(Number(body.validDays) || Number(q.valid_days) || 30);
    const up = await rest('PATCH', `/agreement_quotes?id=eq.${id}`, { status: 'sent', sent_at: sentAt, valid_until: validUntil }, SERVICE);
    if (n.status >= 300 || up.status >= 300) return send(res, 409, { ok: false, message: 'The quote wasn’t numbered on the stand-in.' });
    return send(res, 200, { ok: true, quoteNumber: Number(n.json) || null, sentAt, validUntil });
  }
  if (path === '/credit-note') {
    const mine = await rest('GET', `/invoices?id=eq.${id}&select=id,coach_id,currency,status,paid_minor`, undefined, tok);
    const inv = mine.json?.[0];
    if (!inv) return send(res, 403, { ok: false, message: 'That invoice isn’t yours.' });
    const kind = body.kind === 'credit' ? 'credit' : 'refund';
    const { reasonWords } = await import('../../src/lib/billing/refundTell.js');
    const made = await rest('POST', '/credit_notes', { invoice_id: inv.id, coach_id: inv.coach_id, kind, amount_minor: Math.round(Number(body.amount) || 0),
      currency: inv.currency || 'GBP', reason: reasonWords(body.reasonCode) || (typeof body.reason === 'string' ? body.reason.slice(0, 500) : null) }, SERVICE);
    if (made.status >= 300) return send(res, 409, { ok: false, message: 'That’s more than was settled on this invoice.' });
    return send(res, 200, { ok: true, kind, number: made.json?.[0]?.number || null });
  }
  return send(res, 404, { ok: false, message: 'not in the local stand-in' });
}

// ---- the router ----
const stats = [];
let seq = 0;
function cors(req) {
  return {
    'Access-Control-Allow-Origin': req.headers.origin || '*',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Profile, X-Total-Count, Preference-Applied',
    'Timing-Allow-Origin': '*',
  };
}
function rowsIn(buf, headers) {
  const range = headers['content-range'];
  try {
    const j = JSON.parse(String(buf));
    if (Array.isArray(j)) return j.length;
    return j && typeof j === 'object' ? 1 : 0;
  } catch { /* not JSON */ }
  if (range && /^(\d+)-(\d+)/.test(range)) { const m = /^(\d+)-(\d+)/.exec(range); return Number(m[2]) - Number(m[1]) + 1; }
  return 0;
}
function proxy(req, res, path, body, extraHeaders = {}) {
  return new Promise((resolveP) => {
    const headers = { ...req.headers, ...extraHeaders };
    delete headers.host;
    delete headers['accept-encoding'];
    const up = httpRequest({ host: '127.0.0.1', port: PGRST_PORT, method: req.method, path, headers }, (r) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => resolveP({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
    });
    up.on('error', (e) => resolveP({ status: 502, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ message: `stand-in: ${e.message}` })) }));
    up.end(body);
  });
}
const router = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const c = cors(req);
  if (req.method === 'OPTIONS') { res.writeHead(204, c); res.end(); return; }
  for (const [k, v] of Object.entries(c)) res.setHeader(k, v);
  const started = performance.now();
  const entry = { n: ++seq, at: Date.now(), method: req.method, path: url.pathname + url.search, status: 0, ms: 0, bytes: 0, rows: 0 };
  try {
    if (url.pathname === '/__stats') { send(res, 200, stats.filter((s) => s.n > Number(url.searchParams.get('since') || 0))); return; }
    if (url.pathname === '/__seq') { send(res, 200, { seq }); return; }
    if (url.pathname === '/__auth_mail') { send(res, 200, authMail); return; }
    if (url.pathname === '/__session') {
      const p = await personOf(url.searchParams.get('email'));
      if (!p) { send(res, 404, { msg: 'no such person' }); return; }
      send(res, 200, sessionFor(p, url.searchParams.get('aal') || undefined)); return;
    }
    if ((url.pathname === '/__sql' || url.pathname === '/__exec') && req.method === 'POST') {
      // A suite's own set-up and checks, straight on the database as its owner (this stand-in only; it listens on
      // 127.0.0.1): /__sql runs one statement and answers its rows, /__exec runs several and answers { ok: true }.
      // Either answers { error } when the database refuses (tests/plans/plan-offer.mjs, tests/bugs7dec/lane1.mjs and
      // the partner, search and guest suites ask for both).
      const q = String(await readBody(req));
      try {
        if (url.pathname === '/__sql') send(res, 200, (await ownQuery(q)).rows);
        else { await ownTurn(() => db.exec(q)); }
        // A suite that gives an account another creation time (a standing client standing in for a client made after
        // go-live, the hotfix of 8 Dec) is seen by the next session: the people already read take the new times.
        if (/auth\.users/i.test(q)) await rereadPeople();
        if (url.pathname === '/__exec') send(res, 200, { ok: true });
      } catch (e) { send(res, 200, { error: String(e.message || e) }); }
      return;
    }
    if (url.pathname === '/__notices' && req.method === 'POST') {
      // The stand-in's /api/session-notice (S12, cycle 4): the server's own notices code against this database, Google,
      // Zoom and the email stood in, each email written to STANDIN_SENT (tests/coach/notices-standin.mjs). Like the
      // live route it takes nothing from the asker; `?google=1` stands in a connected Google Calendar.
      const { noticesOnStandIn } = await import('../coach/notices-standin.mjs');
      send(res, 200, await noticesOnStandIn({ base: `http://127.0.0.1:${PORT}`, serviceKey: SERVICE, google: url.searchParams.get('google') === '1' }));
      return;
    }
    if (url.pathname === '/__partner-agreement' && req.method === 'POST') {
      // B136: the stand-in's /api/partner-agreement: the server's own finishing of a partner's signing, as the partner in
      // the Authorization header, the two emails (partner and owner, each with the PDF) written to STANDIN_SENT
      // (tests/partner/partner-agreement-standin.mjs).
      const { partnerAgreementOnStandIn } = await import('../partner/partner-agreement-standin.mjs');
      const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
      const b = JSON.parse(String(await readBody(req)) || '{}');
      send(res, 200, await partnerAgreementOnStandIn({ base: `http://127.0.0.1:${PORT}`, token: tok, serviceKey: SERVICE, version: b.version }));
      return;
    }
    if (url.pathname === '/__plan') {
      // Replays one GET as the person in the Authorization header, with EXPLAIN ANALYZE.
      const target = url.searchParams.get('path');
      if (!target || !target.startsWith('/rest/v1/')) { send(res, 400, { msg: 'path must be a /rest/v1 GET' }); return; }
      const r = await proxy({ method: 'GET', headers: req.headers }, res, target.slice(8), undefined, { accept: 'application/vnd.pgrst.plan+text; for="application/json"; options=analyze|buffers' });
      res.writeHead(r.status, { 'Content-Type': 'text/plain' }); res.end(r.body); return;
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req);
      const r = await proxy(req, res, url.pathname.slice(8) + url.search, body);
      // B492 (cycle 37): after a signing (065's sign_agreement_v2 in the portal, 073's link_sign by link) the server's own
      // step runs here as the live routes run it (api/_signedEngagement.js): the engagement follows a signed package and
      // the drafts the agreement now bills are redrafted. Answered once it has run, so a page reading next sees it.
      if (r.status < 300 && /^\/rest\/v1\/rpc\/(sign_agreement_v2|link_sign)$/.test(url.pathname)) await followSignedHere(url.pathname, body, r.body).catch(() => {});
      const h = { ...r.headers };
      delete h['transfer-encoding']; delete h.connection; delete h['content-length'];
      // Supabase's edge compresses answers; so does this, so 4G bytes are the real ones.
      let wire = r.body;
      if (r.body.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) { wire = gzipSync(r.body); h['content-encoding'] = 'gzip'; }
      res.writeHead(r.status, h);
      res.end(wire);
      Object.assign(entry, { status: r.status, bytes: r.body.length, wire: wire.length, rows: r.status < 300 ? rowsIn(r.body, r.headers) : 0, startMs: Math.round(started) });
    } else if (url.pathname.startsWith('/auth/v1/')) {
      entry.bytes = await gotrue(req, res, url.pathname.slice(8), url);
      entry.status = res.statusCode;
    } else if (url.pathname.startsWith('/standin/v1/') && req.method === 'POST') {
      entry.bytes = await standIn(req, res, url.pathname.slice(11));
      entry.status = res.statusCode;
    } else if (url.pathname.startsWith('/storage/v1/object/')) {
      // B266 (cycle 26): a small file store for the two private buckets, in this process's memory, with 049's rule
      // (a person's own folder, <their account id>/…; the server's key anything), so a kept invoice PDF can be
      // stored and downloaded on the stand-in. Never forwarded anywhere.
      entry.bytes = await storageStandIn(req, res, url);
      entry.status = res.statusCode;
    } else if (url.pathname.startsWith('/functions/v1/') || url.pathname.startsWith('/storage/v1/')) {
      // Never forwarded: an edge function (or any other storage call) is answered here as not available.
      entry.bytes = send(res, 404, { message: 'not in the local stand-in' });
      entry.status = 404;
    } else {
      entry.bytes = send(res, 404, { message: 'not found' });
      entry.status = 404;
    }
  } catch (e) {
    if (!res.headersSent) send(res, 500, { message: `stand-in: ${e.message}` });
    entry.status = 500;
  } finally {
    entry.ms = Math.round((performance.now() - started) * 10) / 10;
    if (!url.pathname.startsWith('/__') && !req.headers['x-standin-job']) stats.push(entry);
  }
});
router.listen(PORT, '127.0.0.1');

// Wait for PostgREST's schema cache.
for (let i = 0; i < 240; i += 1) {
  const ok = await new Promise((r) => {
    const q = httpRequest({ host: '127.0.0.1', port: PGRST_PORT, path: '/', method: 'GET', headers: { Authorization: `Bearer ${ANON_KEY}` } }, (x) => { x.resume(); r(x.statusCode < 500); });
    q.on('error', () => r(false));
    q.end();
  });
  if (ok) break;
  await new Promise((r) => setTimeout(r, 500));
}
console.log(`stand-in API ready on http://localhost:${PORT}, ${Math.round((Date.now() - t0) / 1000)} s`);
if (process.env.SCALE_PRINT_ANON) console.log(`anon key (local stand-in only): ${ANON_KEY}`);

// The scheduler's billing job on the stand-in (cycle 6, 22a on the server; 127): every 2 seconds, the pending Mark as
// settled marks whose 12 seconds have passed are settled through the server's own round (billing-standin.mjs's
// scheduledOnStandIn; pg_cron asks it every 10 seconds on Supabase), so a tab closed inside the 12 seconds still settles.
// Its own requests carry x-standin-job and are left out of the request stats. STANDIN_JOBS=0 turns it off.
if (process.env.STANDIN_JOBS !== '0') {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const { scheduledOnStandIn } = await import('../coach/billing-standin.mjs');
      await scheduledOnStandIn({ base: `http://127.0.0.1:${PORT}`, serviceKey: SERVICE });
    } catch { /* a database before 127: nothing waits */ } finally { running = false; }
  }, 2000);
  timer.unref?.();
}

async function stop() {
  try { pgrst.kill('SIGTERM'); } catch { /* gone */ }
  router.close();
  await socket.stop().catch(() => {});
  await db.close().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

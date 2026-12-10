// The local stand-in's own check (cycle 7, h10): the sign-in stand-in's invite, sign-up, verify, password and
// authenticator routes (C54), and the router's own statements never running inside PostgREST's open transaction.
// LOCAL STAND-IN ONLY: nothing hosted, nothing sent.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> node tests/scale/standin-auth-check.mjs
//
// It writes only invented people (standin-check-<n>@example.com), so it can run on any suite's stand-in.
import { ANON_KEY, signJwt } from './local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54400';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const stamp = Date.now().toString(36);
let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const json = { 'Content-Type': 'application/json', apikey: ANON_KEY };
const post = (path, body, headers = {}) => fetch(`${API}${path}`, { method: 'POST', headers: { ...json, ...headers }, body: JSON.stringify(body) });
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const mailFor = async (email, kind) => (await (await fetch(`${API}/__auth_mail`)).json()).filter((m) => m.to === email && m.kind === kind).pop();
const tokenOf = (link) => new URL(link).searchParams.get('token_hash');

// A1 An invite needs the service role, makes the person (the profile trigger runs), keeps the email with the
//    invite page's token link, and a second invite to the same email is refused as Supabase refuses it.
const invited = `standin-check-${stamp}-a@example.com`;
let r = await post('/auth/v1/invite', { email: invited, data: { first_name: 'Ngaio' } });
check('A1 an invite without the service role is refused', r.status === 401, r.status);
r = await post(`/auth/v1/invite?redirect_to=${encodeURIComponent('http://127.0.0.1:1/auth/invite')}`, { email: invited, data: { first_name: 'Ngaio' } }, { Authorization: `Bearer ${SERVICE}` });
const user = await r.json();
check('A1 the invite makes the person, invited and unconfirmed', r.status === 200 && user.invited_at && !user.email_confirmed_at && user.user_metadata?.first_name === 'Ngaio', JSON.stringify(user).slice(0, 200));
const prof = await sql(`select count(*)::int n from public.profiles where email = '${invited}'`);
check('A1 the profile trigger made their profile', prof?.[0]?.n === 1, JSON.stringify(prof));
const inviteMail = await mailFor(invited, 'invite');
check('A1 the invite email is kept with the invite page\'s token link', inviteMail && /\/auth\/invite\?token_hash=[0-9a-f]+&type=invite$/.test(inviteMail.link), inviteMail?.link);
r = await post('/auth/v1/invite', { email: invited }, { Authorization: `Bearer ${SERVICE}` });
// As GoTrue (B140's Send the invite again, cycle 8): an invited person who hasn't opened it yet is sent it again.
const mailsTo = async (email) => (await (await fetch(`${API}/__auth_mail`)).json()).filter((m) => m.to === email && m.kind === 'invite').length;
check('A1 a second invite before it is opened is sent again (200, a second email)', r.status === 200 && (await mailsTo(invited)) === 2, r.status);

// A2 The link's token signs them in once; a second use is refused. The second invite above replaced the first one's
// token, as Supabase's does (B224, cycle 25; tests/scale/stack.mjs), so the link to open is the newest email's.
const latestInvite = await mailFor(invited, 'invite');
check('A2 the second invite replaced the first link', latestInvite && tokenOf(latestInvite.link) !== tokenOf(inviteMail.link));
r = await post('/auth/v1/verify', { token_hash: tokenOf(inviteMail.link), type: 'invite' });
check('A2 the first, replaced link is refused', r.status === 403, r.status);
r = await post('/auth/v1/verify', { token_hash: tokenOf(latestInvite.link), type: 'invite' });
const session = await r.json();
const again = await post('/auth/v1/invite', { email: invited }, { Authorization: `Bearer ${SERVICE}` });
check('A2 once opened, another invite to the same email is refused (422), as Supabase refuses it', again.status === 422, again.status);
check('A2 the invite link gives a session', r.status === 200 && session.access_token && session.user?.email === invited, r.status);
r = await post('/auth/v1/verify', { token_hash: tokenOf(latestInvite.link), type: 'invite' });
check('A2 the same link a second time is refused', r.status === 403, r.status);

// A3 Set my password keeps the password and the terms record; the password signs in, a wrong one doesn't.
r = await fetch(`${API}/auth/v1/user`, { method: 'PUT', headers: { ...json, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ password: 'Harbour-Lights-2026', data: { terms_version: 'check' } }) });
const updated = await r.json();
check('A3 the password and metadata are kept', r.status === 200 && updated.user_metadata?.terms_version === 'check' && updated.user_metadata?.first_name === 'Ngaio', JSON.stringify(updated.user_metadata));
r = await post('/auth/v1/token?grant_type=password', { email: invited, password: 'Harbour-Lights-2026' });
check('A3 their own password signs in', r.status === 200, r.status);
r = await post('/auth/v1/token?grant_type=password', { email: invited, password: 'not-it-at-all' });
check('A3 a wrong password is refused', r.status === 400, r.status);

// A4 An authenticator: enrol, verify any six digits (aal2), listed as verified; unenrol takes one off.
r = await post('/auth/v1/factors', { factor_type: 'totp', friendly_name: 'The Clarity Portal' }, { Authorization: `Bearer ${session.access_token}` });
const factor = await r.json();
check('A4 enrol gives a key and an otpauth address', r.status === 200 && factor.totp?.secret && /^otpauth:\/\/totp\//.test(factor.totp?.uri || ''), r.status);
await post(`/auth/v1/factors/${factor.id}/challenge`, {}, { Authorization: `Bearer ${session.access_token}` });
r = await post(`/auth/v1/factors/${factor.id}/verify`, { code: '123456' }, { Authorization: `Bearer ${session.access_token}` });
const aal2 = await r.json();
const claims = aal2.access_token ? JSON.parse(Buffer.from(aal2.access_token.split('.')[1], 'base64url').toString()) : {};
check('A4 six digits turn it on and give aal2', r.status === 200 && claims.aal === 'aal2', r.status);
const me = await (await fetch(`${API}/auth/v1/user`, { headers: { ...json, Authorization: `Bearer ${aal2.access_token}` } })).json();
check('A4 the person lists one verified factor', (me.factors || []).filter((f) => f.status === 'verified').length === 1, JSON.stringify(me.factors));

// A5 A sign-up keeps its confirmation email; it can't sign in until the link is opened; an existing email answers
//    with no identities (Supabase's own answer).
const signed = `standin-check-${stamp}-b@example.com`;
r = await post(`/auth/v1/signup?redirect_to=${encodeURIComponent('http://127.0.0.1:1/auth/confirmed')}`, { email: signed, password: 'Tide-Tables-2026', data: { first_name: 'Rangi' } });
const made = await r.json();
check('A5 a sign-up answers the person with no session', r.status === 200 && !made.access_token && (made.identities || []).length === 1, r.status);
r = await post('/auth/v1/token?grant_type=password', { email: signed, password: 'Tide-Tables-2026' });
check('A5 before the link, signing in is refused as unconfirmed', r.status === 400 && (await r.json()).code === 'email_not_confirmed', r.status);
const confirmMail = await mailFor(signed, 'confirm_signup');
check('A5 the confirmation email is kept with its token link', confirmMail && /\/auth\/confirmed\?token_hash=[0-9a-f]+&type=email$/.test(confirmMail.link), confirmMail?.link);
r = await post('/auth/v1/verify', { token_hash: tokenOf(confirmMail.link), type: 'email' });
check('A5 the confirmation link signs them in', r.status === 200 && (await r.json()).access_token, r.status);
r = await post('/auth/v1/token?grant_type=password', { email: signed, password: 'Tide-Tables-2026' });
check('A5 after the link, their password signs in', r.status === 200, r.status);
r = await post('/auth/v1/signup', { email: 'local-client@example.com', password: 'Tide-Tables-2026' });
check('A5 an email that already has an account answers with no identities', r.status === 200 && (await r.json()).identities?.length === 0, r.status);

// B1 The router's own statements never run inside PostgREST's transaction: /__sql answers as the database's owner
//    while signed-in reads and writes run alongside (cycle 7's sweep saw `authenticated`, empty answers and 25P02).
const sam = await (await fetch(`${API}/__session?email=local-client@example.com`)).json();
const asSam = { ...json, Authorization: `Bearer ${sam.access_token}`, Prefer: 'return=minimal' };
let stop = false;
const load = (async () => {
  let n = 0;
  while (!stop) {
    n += 1;
    await Promise.all([
      fetch(`${API}/rest/v1/person_settings?select=*`, { headers: asSam }),
      fetch(`${API}/rest/v1/rpc/my_coach`, { method: 'POST', headers: asSam, body: '{}' }),
      fetch(`${API}/rest/v1/todos?select=id&limit=5`, { headers: asSam }),
    ]);
  }
  return n;
})();
const users = [];
for (let i = 0; i < 60; i += 1) users.push(sql('select current_user as u, (select count(*)::int from auth.users) as n'));
const answers = await Promise.all(users);
stop = true;
const rounds = await load;
const wrong = answers.filter((a) => !Array.isArray(a) || a[0]?.u !== 'postgres' || !(a[0]?.n > 0));
check(`B1 60 statements under load (${rounds} rounds of signed-in requests) all ran as the owner`, wrong.length === 0, JSON.stringify(wrong.slice(0, 3)));
const after = await fetch(`${API}/rest/v1/todos?select=id&limit=1`, { headers: asSam });
check('B1 PostgREST still answers after the load', after.status === 200, after.status);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

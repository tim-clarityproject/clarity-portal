// C56 (cycle 8, migration 151; sweep slice 2: saved recovery codes refused on a new device). Every ask for the codes
// used to make a NEW set, so the set a coach downloaded first stopped working. Since 151 one pending set is made once
// and read back (the same codes in every tab, after a reload and on another page), the codes in force keep working
// until "I've saved them somewhere safe." and Done, and Keep my old codes deletes the waiting set. The rules are run
// on the local stand-in by supabase/151_recovery_codes_one_pending_set_test.sql and walked in a browser by
// tests/signin/c56-codes.mjs; this file fails if the migration's text or the page's data calls lose one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cancelRecoveryCodes, forgetCoachAuthReady, loadCoachAuth, makeRecoveryCodes, markCodesSaved } from '../../src/lib/signIn/coachAuthData.js';
import { COACH_AUTH_WORDS } from '../../src/lib/signIn/coachAuth.js';

const SQL = readFileSync(new URL('../../supabase/migrations/151_recovery_codes_one_pending_set.sql', import.meta.url), 'utf8');
const PAGE = readFileSync(new URL('../../src/pages/signin/CoachAuth.jsx', import.meta.url), 'utf8');
const squash = (s) => s.replace(/\s+/g, ' ');
function body(name) {
  const at = SQL.indexOf(`create or replace function public.${name}(`);
  assert.ok(at >= 0, `151 has ${name}`);
  const start = SQL.indexOf('$$', at);
  return squash(SQL.slice(start, SQL.indexOf('$$;', start + 2)));
}

test('151: make answers the waiting set when there is one, and never touches the codes in force', () => {
  const make = body('coach_recovery_codes_make');
  const read = make.indexOf('select * into p from public.coach_recovery_pending where user_id = me');
  const madeOnlyIfNone = make.indexOf('if p.user_id is null then');
  assert.ok(read > 0 && madeOnlyIfNone > read, 'the waiting set is read first; a set is made only when none waits');
  assert.doesNotMatch(make, /delete from public\.coach_recovery_codes/, 'making a set never stops the old codes');
  assert.doesNotMatch(make, /codes_saved_at = null/, 'nor un-saves them (so no other page is sent to the codes)');
  assert.match(make, /'keeps_old', a\.codes_saved_at is not null and exists \(select 1 from public\.coach_recovery_codes where user_id = me and used_at is null\)/, 'only saved old codes are offered to keep');
});

test('151: the waiting set is nobody’s to read; it comes into force hashed, and its plain codes go', () => {
  const s = squash(SQL);
  assert.match(s, /revoke all on public\.coach_recovery_pending from public, anon, authenticated;/);
  assert.doesNotMatch(s, /grant [a-z, ]+ on public\.coach_recovery_pending to (anon|authenticated)/);
  const promote = body('_coach_codes_promote');
  assert.match(promote, /delete from public\.coach_recovery_codes where user_id = p_user/);
  assert.match(promote, /extensions\.crypt\(public\._coach_code_plain\(p\.codes\[i\]\), extensions\.gen_salt\('bf', 10\)\)/);
  assert.match(promote, /delete from public\.coach_recovery_pending where user_id = p_user/);
});

test('151: Keep my old codes deletes the waiting set only when there are old codes to keep', () => {
  const cancel = body('coach_recovery_codes_cancel');
  assert.ok(cancel.indexOf("'nothing_to_keep'") < cancel.indexOf('delete from public.coach_recovery_pending'));
  assert.match(cancel, /return jsonb_build_object\('status', 'kept'\)/);
});

test('151: a code from a set shown but never ticked still gets the coach in (no lockout)', () => {
  const use = body('coach_recovery_code_use');
  assert.match(use, /from public\.coach_recovery_pending p, unnest\(p\.codes\) with ordinality/);
  assert.match(use, /perform public\._coach_codes_promote\(me\)/);
});

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
function standIn(answers, state = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === 'coach_auth_state') return { data: { coach: true, owner: false, codes_left: 10, codes_total: 10, codes_saved: true, session_ok: true, ...state }, error: null };
      return { data: answers[name] ?? null, error: null };
    },
    from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
    auth: { mfa: { listFactors: async () => ({ data: { totp: [] } }), getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }) } },
  };
}
const CODES = ['k7q2-9fmd', 'x3vp-r8tn', 'b6wh-2jcq', 'm9ze-t4ra', 'p2nd-7wkf', 'c8yt-3hsm', 'r5gq-6vbe', 'h4mj-9xpd', 'w7tc-2nzk', 'f3rb-8qyh'];

test('the page’s data calls: the waiting set says whether old codes stay, the state says a set waits, Keep my old codes names its set', async () => {
  const storage = memory();
  forgetCoachAuthReady(storage);
  const sb = standIn({
    coach_recovery_codes_make: { status: 'made', codes: CODES, made_at: '2026-12-09T09:00:00Z', set_id: 's2', pending: true, keeps_old: true },
    coach_recovery_codes_cancel: { status: 'kept' },
    coach_recovery_codes_saved: { status: 'saved' },
  }, { codes_pending: true });
  assert.equal((await loadCoachAuth(sb, { id: 'u1' }, { storage })).codesPending, true);
  const made = await makeRecoveryCodes(sb, { storage });
  assert.deepEqual([made.setId, made.keepsOld], ['s2', true]);
  assert.equal((await cancelRecoveryCodes(sb, 's2', { storage })).status, 'kept');
  assert.deepEqual(sb.calls.find(([n]) => n === 'coach_recovery_codes_cancel')[1], { p_set: 's2' });
  assert.equal((await markCodesSaved(sb, 's2', { storage })).status, 'saved');
  for (const status of ['none', 'nothing_to_keep', 'replaced', 'needs_code']) {
    const other = standIn({ coach_recovery_codes_cancel: { status } });
    assert.equal((await cancelRecoveryCodes(other, 's2', { storage })).status, status);
  }
  assert.equal((await cancelRecoveryCodes(standIn({ coach_recovery_codes_cancel: { status: 'odd' } }), null, { storage })).status, 'error');
});

test('the codes page asks the server on every arrival (never a set of its own), and has one shape however it was reached (B159)', () => {
  const effect = PAGE.slice(PAGE.indexOf('export function CoachCodes()'), PAGE.indexOf('const open = async'));
  assert.doesNotMatch(effect, /const kept = heldFor\(userId\);\s*if \(kept\) \{ setSet\(kept\); return; \}/, 'a held set no longer skips the server');
  assert.match(effect, /now\.codesSaved && now\.codesTotal > 0 && !now\.codesPending/);
  assert.match(PAGE, /const afterMakeNew = fromSecurity \|\| set\?\.keepsOld === true;/, 'a second tab or a reload knows Make new codes from the server');
  assert.match(PAGE, /\{afterMakeNew \? W\.buttonSecurity : W\.button\}/);
  assert.equal(COACH_AUTH_WORDS.codes.buttonSecurity, 'Done');
  assert.equal(COACH_AUTH_WORDS.codes.keepOld, 'Keep my old codes');
  assert.equal(COACH_AUTH_WORDS.security.codesKept, 'Your old recovery codes still work.');
});

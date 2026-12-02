// No personal data in any address (fix list 4, w; Tim, 2 Dec 2026). A guest link carried the guest's email
// (/guest/<token>?email=…), and an address ends up in browser history, server logs and referrers. A link's token already
// identifies the person: the page asks the server for anything it needs to fill in. This reads every file the portal
// and its server run (src, api, supabase/functions) and fails on code that puts an email into an address or reads one
// out of it, outside the list below with its reason. A mailto: link is an email, not an address someone visits, so it
// may name the address it writes to. Comments are skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guestLinkUrl, guestShareText } from '../../src/lib/coach/guestLinkWords.js';
import { searchWithoutEmail } from '../../src/lib/guest/rules.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIRS = ['src', 'api', 'supabase/functions'].map((d) => join(ROOT, d));

/** Lines allowed, by file and the words they hold, and why. */
const ALLOWED = Object.freeze([
  { file: 'src/pages/emailPreview/EmailPreview.jsx', has: "get('email')", why: '/email-preview?email= names which template to show (a key such as "welcome"), never an address' },
]);

// An email put into an address, or read out of one.
const PROBLEMS = [
  { name: 'an email in a query string', re: /[?&](e-?mail|for_email|email_address|address)=/i },
  { name: 'an email set on URLSearchParams', re: /\.(set|append)\(\s*['"`](e-?mail|for_email|address)['"`]/i },
  { name: 'URLSearchParams made with an email', re: /new URLSearchParams\(\s*\{[^}]*\b(e-?mail|for_email)\b/i },
  { name: 'an email read from the address', re: /(searchParams|URLSearchParams\([^)]*\))\s*\.get\(\s*['"`](e-?mail|for_email|address)['"`]/i },
  { name: 'an email read from the address', re: /\bfirst\.get\(\s*['"`]email['"`]/ },
  { name: 'an email encoded into an address', re: /encodeURIComponent\(\s*[\w.?]*(e-?mail|Email)\b[\w.?]*\s*\)/ },
];

function files(dir) {
  let names;
  try { names = readdirSync(dir); } catch { return []; }
  return names.flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' || name === '__tests__' ? [] : files(path);
    return /\.(jsx?|mjs|ts)$/.test(name) ? [path] : [];
  });
}

const comment = (line) => /^\s*(\/\/|\/?\*)/.test(line);

test('no link builder puts an email in an address, and no page reads one from it', () => {
  const found = [];
  for (const path of DIRS.flatMap(files)) {
    const file = relative(ROOT, path);
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
      if (comment(line) || /mailto:/.test(line)) return;
      for (const p of PROBLEMS) {
        if (!p.re.test(line)) continue;
        if (ALLOWED.some((a) => a.file === file && line.includes(a.has))) continue;
        found.push(`${file}:${i + 1} ${p.name}: ${line.trim().slice(0, 140)}`);
      }
    });
  }
  assert.deepEqual(found, [], `Personal data never goes in an address (fix list 4, w):\n${found.join('\n')}`);
});

test('the check catches what it is for', () => {
  const caught = (line) => PROBLEMS.some((p) => p.re.test(line));
  assert.ok(caught('return e ? `${base}?email=${encodeURIComponent(e)}` : base;'));
  assert.ok(caught("navigate(`/auth/sign-up?email=${encodeURIComponent(visit.email)}`)"));
  assert.ok(caught("const e = searchParams.get('email') || '';"));
  assert.ok(caught("url.searchParams.set('email', to);"));
  assert.ok(caught('`${origin}/health-check/${token}&email=${email}`'));
  assert.ok(!caught("const href = `${origin}/l/${token}`;"));
});

test('a guest link and its copied words carry no email', () => {
  const url = guestLinkUrl('/guest/abc', 'https://portal.test');
  assert.equal(url, 'https://portal.test/guest/abc');
  assert.ok(!/@|%40/.test(guestShareText({ tool: 'grow', url, code: 'ABC234', firstName: 'Sam', coachFirst: 'Tim' })));
  // An older link's ?email= comes out of the address bar, the rest kept.
  assert.equal(searchWithoutEmail('?email=sam%40example.invalid&step=2'), '?step=2');
});

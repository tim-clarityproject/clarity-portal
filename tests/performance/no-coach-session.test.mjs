// Tim, 29 Oct: "Next coaching session" stays hidden until the coach portal
// exists (M15's coach view). Nothing a person can see may show it: every
// source file, page and piece of page text is searched. The browser side
// is checked too: tests/popups.mjs reads every page it opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const TEXT = /next\s+coaching\s+session/i;
const KINDS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx', '.html', '.css', '.json', '.md']);

function files(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return KINDS.has(extname(name)) ? [path] : [];
  });
}

// Since Phase 6a run 1 (19 Nov) the coach portal exists: its own pages
// (src/pages/coach, a coach's view of a client, as M11 draws it) name the
// section, and it fills when the calendar arrives. Nothing a client can see
// may show it yet: every other source file is still searched.
const COACH_PORTAL = /^src\/(pages|lib)\/coach\//;
// M29 (Tim approved the one-click links on 30 Nov 2026): the booking link's page reads "Your next coaching session, 60
// minutes on Zoom." and its email "book your next coaching session". Those two files alone, word for word as approved.
const M29 = new Set(['src/pages/oneClick/OneClickPage.jsx', 'src/lib/email/linkEmails.js']);

test('"Next coaching session" is shown nowhere in the client portal (the coach portal alone names it)', () => {
  const found = [...files('src'), ...files('public'), 'index.html', 'health-check.html']
    .filter((f) => !COACH_PORTAL.test(f.replace(/\\/g, '/')) && !M29.has(f.replace(/\\/g, '/')))
    .filter((f) => existsSync(f) && TEXT.test(readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], `found in ${found.join(', ')}`);
});

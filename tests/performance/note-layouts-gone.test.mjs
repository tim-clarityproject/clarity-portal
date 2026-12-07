// Note layouts is removed from coach Settings and from the settings search (NEXT.md 7 Dec, 20:35, item 8; item 52 is
// Skip). The stored data stays: coach_settings.note_layouts (049) is never dropped or cleared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { SETTINGS_SECTIONS, settingsSectionsFor } from '../../src/lib/coach/navigation.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Settings has no Note layouts section, for the owner or an associate', () => {
  assert.equal(SETTINGS_SECTIONS.some((s) => s.key === 'layouts' || /note layouts/i.test(s.label)), false);
  for (const owner of [true, false]) assert.equal(settingsSectionsFor(owner, true).some((s) => /note layouts/i.test(s.label)), false);
});

test('no pane, search row or words for it are left in the coach portal', () => {
  const settings = read('src/pages/coach/Settings.jsx');
  assert.doesNotMatch(settings, /function NoteLayouts|layouts: NoteLayouts/);
  // The settings search lists settingsSectionsFor's sections, so Note layouts can't be found there.
  assert.match(read('src/pages/coach/frameParts.jsx'), /settingsSectionsFor\(isOwner\)\.map/);
  assert.doesNotMatch(read('src/lib/coach/model.js'), /Note layouts/);
});

test('the stored note_layouts are kept: no migration drops or clears them', () => {
  assert.match(read('supabase/migrations/049_coach_portal_foundation.sql'), /note_layouts\s+jsonb/);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql'))) {
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /drop column[^;]*note_layouts|note_layouts\s*=\s*'\{\}'/i, f);
  }
});

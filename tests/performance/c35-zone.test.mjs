// Cycle 35, helper zone (NEXT.md 10 Dec 12:22): B464 (the zone line one line on a phone, the hours tick only after Use
// it), B463 (the client's zone question the same calm line at the top of the client frame, not a sheet), B482 point 4
// (Needs you's summary detail says "Write …" once, "Open the write-up") and point n (No limit first in the calls-a-day
// picker). The browser check is tests/c35/zone.mjs (run-suites' c35-zone, 1280 and 390, c01 and c04).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zoneQuestion, zoneQuestionWords } from '../../src/lib/time/travelZone.js';
import { summaryItems } from '../../src/lib/coach/day.js';
import * as cal from '../../src/lib/coach/calendar.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const between = (s, a, b) => s.slice(s.indexOf(a), b ? s.indexOf(b, s.indexOf(a)) : undefined);

// ---------------------------------------------------------------- B464
test('B464: the words are one line, "You\'re on New York time. Use it · Keep UK time", the zones named by place', () => {
  const rowan = zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, device: 'America/New_York' });
  // B464 (cycle 37; 18:22 4d): the tick reads "Use these hours there too", and the line comes in parts for the phone's cut.
  assert.deepEqual(zoneQuestionWords(rowan), { line: "You're on New York time.", parts: { before: "You're on ", place: 'New York', after: ' time.' }, use: 'Use it', keep: 'Keep UK time', moveHours: 'Use these hours there too' });
  const joaquin = zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, device: 'America/Chicago' });
  assert.equal(`${zoneQuestionWords(joaquin).line} ${zoneQuestionWords(joaquin).use} · ${zoneQuestionWords(joaquin).keep}`, "You're on Chicago time. Use it · Keep UK time");
  // On the way home: "You're back on UK time. Use it · Keep Chicago time", and no tick (coming home puts the hours back).
  const home = zoneQuestion({ home: 'Europe/London', inUse: 'America/Chicago', answers: { 'America/Chicago': 'use' }, device: 'Europe/London' });
  assert.deepEqual(zoneQuestionWords(home), { line: "You're back on UK time.", parts: { before: "You're back on ", place: 'UK', after: ' time.' }, use: 'Use it', keep: 'Keep Chicago time', moveHours: null });
});

test('B464: the line holds the words and the two answers only; the tick is its own line, asked after Use it', () => {
  const zq = read('src/components/ZoneQuestion.jsx');
  const line = between(zq, 'export function ZoneLine', 'export function HoursLine');
  assert.ok(!/Checkbox|IconButton|Sheet|role="dialog"/.test(line), 'no tick, no ×, nothing over the page');
  assert.match(line, /<span className="ds-zone-line-words" title=\{words\.line\}>/);
  assert.match(line, /<span className="ds-zone-line-place">\{words\.parts\.place\}<\/span>/);
  assert.match(line, /onClick=\{\(\) => onAnswer\(true\)\}>\{words\.use\}<\/button>/);
  assert.match(line, /<span className="ds-zone-line-dot" aria-hidden="true">·<\/span>/);
  assert.match(line, /onClick=\{\(\) => onAnswer\(false\)\}>\{words\.keep\}<\/button>/);
  const hours = between(zq, 'export function HoursLine', 'export function CoachZoneAsk');
  assert.match(hours, /<Checkbox checked=\{false\} onChange=\{\(on\) => \{ if \(on\) onMove\(\); \}\}>\{words\.moveHours\}<\/Checkbox>/);
  assert.match(hours, /<IconButton label="Not now"/);
  const ask = between(zq, 'export function CoachZoneAsk');
  // Use it sets the tick in the line's place at once; its "Saved" waits (a toast scrolls the page under it).
  assert.match(ask, /const tick = use && Boolean\(zoneQuestionWords\(q\)\.moveHours\);/);
  assert.match(ask, /if \(tick\) setHours\(\{ zone: q\.zone, before, status: null \}\);/);
  assert.match(ask, /coachZoneChange\(\{ settings: before, zone: q\.zone, use, moveHours: false \}\), tick\)/);
  // Ticked: the hours move, worked out from the settings as they were when asked.
  assert.match(ask, /coachZoneChange\(\{ settings: h\.before, zone: h\.zone, use: true, moveHours: true \}\)/);
  assert.match(ask, /if \(hours\) return <HoursLine zone=\{hours\.zone\} onMove=\{moveHours\} onClose=\{leaveHours\} \/>;/);
  assert.match(ask, /return <ZoneLine question=\{question\} onAnswer=\{answer\} \/>;/);
});

test('B464: under 1024px the line is a strip under the header, its words on the page\'s left edge; on a laptop sized to its words', () => {
  const css = read('src/components/design/frame.css');
  const part = css.slice(css.indexOf('/* ---------- The zone line'));
  assert.match(part, /\.ui-root \.ds-zone-line \{[^}]*width: fit-content;[^}]*background: var\(--raised\);/);
  assert.match(part, /@media \(max-width: 1023px\) \{\s*\.ui-root \.ds-zone-line \{\s*width: 100%;\s*margin: 0;\s*padding: 0 var\(--space-px20\);\s*border-radius: 0;/);
  assert.match(part, /\.ds-frame-root--focus \.ds-zone-line \{ display: none; \}/);
  assert.match(part, /\.ds-zone-line-use::after \{[^}]*width: var\(--tap-min\);/, '"Use it" is tapped 44px wide');
  assert.ok(!/cc-zone-line/.test(read('src/pages/coach/coach.css')), 'one line\'s look, in one place');
});

// ---------------------------------------------------------------- B463
test('B463: the client is asked in the same line, drawn under each page\'s header, never a sheet', () => {
  const ask = read('src/components/ZoneAsk.jsx');
  assert.ok(!/ZoneQuestion\b(?!\.)|<Sheet|role="dialog"/.test(ask.replace(/from '\.\/ZoneQuestion'/, '')), 'no sheet');
  assert.match(ask, /return createPortal\(<ZoneLine question=\{state\.question\} onAnswer=\{answer\} \/>, slot\);/);
  assert.match(ask, /if \(!slot \|\| !state\?\.question\) return null;/);
  // What it saves is as before: the travel zone and the answers on the account, the day's zone, the coach's record.
  assert.match(ask, /setPreferences\(userId, \{ travel_zone: next\.travelZone, zone_answers: next\.answers \}\)/);
  assert.match(ask, /supabase\.rpc\('set_my_travel_zone', \{ p_zone: next\.travelZone \}\)/);
  assert.match(ask, /if \(inUse\) noteDayZone\(userId, inUse\); else setAppDayZone\(null\);/);
  assert.match(ask, /answersOnReturn\(\{ home, device: deviceZone\(\), answers \}\)/);
  // The place: DesignHeader keeps it right after the header; ClientFrame holds the question once.
  const header = read('src/components/DesignHeader.jsx');
  assert.match(header, /<div className="ds-zone-slot" ref=\{zoneSlot\} \/>/);
  assert.ok(header.indexOf('className="ds-zone-slot"') > header.indexOf('hdr-frame-root'), 'after the header');
  const frame = read('src/components/SiteMenu.jsx');
  assert.match(frame, /<ZoneSlotProvider>\s*<PortalFrame/);
  assert.match(frame, /\{userId && !preparing && <ClientZoneAsk key=\{`zone-\$\{userId\}`\} \/>\}/);
  assert.match(read('src/components/design/frame.css'), /\.ui-root \.ds-zone-slot \{ display: contents; \}/);
});

test('B463: the place is the newest header\'s, and only its own going clears it', async () => {
  const src = read('src/components/zoneSlot.js');
  assert.match(src, /if \(el\) \{ own\.current = el; setSlot\(el\); return; \}/);
  assert.match(src, /setSlot\(\(cur\) => \(cur === was \? null : cur\)\);/);
});

// ---------------------------------------------------------------- B482 point 4
test('B482 point 4: an unwritten summary says "Write …" once (the row); the detail says what\'s waiting, "Open the write-up"', () => {
  const now = new Date('2026-12-10T11:00:00Z');
  const clients = [{ id: 'p1', name: 'Dana Whitlock' }];
  const groups = [{ id: 'g1', name: 'Harbour Rowing leaders' }];
  const sessions = [
    { id: 's1', profile_id: 'p1', outcome: 'held', starts_at: '2026-12-08T10:00:00Z', minutes: 60, recap: '' },
    { id: 's2', group_id: 'g1', outcome: 'held', starts_at: '2026-12-09T10:00:00Z', minutes: 60, recap: '' },
  ];
  const [dana, team] = summaryItems({ sessions, clients, groups, now, todayKey: '2026-12-10' });
  assert.equal(dana.title, 'Write Dana’s summary');
  assert.equal(dana.line, 'From Tue 8 Dec');
  assert.equal(dana.say, 'Dana’s summary from Tue 8 Dec isn’t written yet.');
  assert.ok(!/Write/.test(dana.say));
  assert.match(team.say, /^The summary for Harbour Rowing leaders from .+ isn’t written yet\.$/);
  const panel = read('src/pages/coach/needsYou/panels.jsx');
  const card = between(panel, "if (item.kind === 'summary') {", "if (item.kind === 'block_low')");
  assert.match(card, /<p className="ny-say">\{unwritten \? item\.say : `\$\{item\.title\}\.`\}<\/p>/);
  assert.match(card, /\{unwritten \? 'Open the write-up' : 'Open the summary'\}/);
  assert.ok(!/Write the summary/.test(card));
});

// ---------------------------------------------------------------- B482 point n
test('B482 point n: No limit comes first in the calls-a-day picker, Settings\' and each call type\'s', () => {
  for (const key of ['per_day', 'day_limit']) {
    const opts = cal.limitOptions(key, 5);
    assert.deepEqual(opts[0], { value: cal.NO_LIMIT, label: 'No limit' });
    assert.equal(opts[1].label, '1 call');
    assert.equal(opts.at(-1).label, '12 calls');
    assert.equal(cal.limitOptions(key, 20)[0].label, 'No limit', 'an older value never pushes it down');
  }
  assert.ok(!cal.limitOptions('notice', 24).some((o) => o.label === 'No limit'), 'only the calls a day have it');
});

// The Health Check's colour and type rule (M7b version 52.2; the restyle's Step 6, 30 Nov) and its lasting
// check, scripts/check-health-check-style.mjs, which the build runs: no coral but a mistake line, and Nekst only
// for page titles. Fixtures that must fail (a planted coral, a planted Nekst) and must pass (the mistake line, a
// page title), the on-screen reading's own fixtures, then the Health Check's real files.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CORAL_NAMES, cssProblems, fileProblems, hcFiles, healthCheckStyleProblems, isCoral, paintProblems, scriptProblems,
} from '../../scripts/check-health-check-style.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('a planted coral in the Health Check\'s CSS fails, by token or written out, at rest or on hover', () => {
  for (const css of [
    '.ui-root .hc-pn--co { border: 2px solid var(--coral-soft-text); }',
    '.ui-root .hc-out-begin .ds-btn { background: var(--coral); }',
    '@media (hover: hover) { .ui-root .hc-prow:hover .hc-pt b { color: var(--coral-text); } }',
    '.ui-root .hc-bigplay-mark { background-color: #FF6F5C; }',
    '.ui-root .hc-dot-ring { stroke: rgb(255, 111, 92); }',
    '.ui-root .hc-q--co { color: #ffbd9e; }',
    '.ui-root .hc-capbar { color: var(--error-text); }',
    '.ui-root .hc-out { --hc-mark: var(--accent); }',
  ]) assert.equal(cssProblems(css).length, 1, css);
  // Every older coral name is caught.
  for (const name of CORAL_NAMES) assert.equal(cssProblems(`.ui-root .x { color: var(${name}); }`).length, 1, name);
});

test('the mistake line keeps its coral, and a coral word in a comment is not a colour', () => {
  assert.deepEqual(cssProblems('.ui-root .ds-error { color: var(--error-text); }'), []);
  assert.deepEqual(cssProblems('.ui-root .hc-out-problem .ds-error, .ui-root .hc-out .ds-error .ds-line { color: var(--error-text); }'), []);
  assert.deepEqual(cssProblems('/* Needs attention was a soft coral double ring (var(--coral-soft-text)) */ .ui-root .hc-pn--co { border-color: var(--text); }'), []);
  // A rule shared by a mistake and something else is not a mistake line.
  assert.equal(cssProblems('.ui-root .ds-error, .ui-root .hc-gap { color: var(--error-text); }').length, 1);
});

test('Nekst outside a page title fails; the title keeps it', () => {
  assert.equal(cssProblems('.ui-root .ds-guide-label { font-family: var(--font-brand); }').length, 1);
  assert.equal(cssProblems(".ui-root .hc-k { font: 13px 'Nekst', sans-serif; }").length, 1);
  assert.deepEqual(cssProblems('.ui-root .hc-out .hc-out-t1 { font-family: var(--font-brand); }'), []);
});

test('the scripts: an inline coral or Nekst fails, comments and plain words never do', () => {
  assert.equal(scriptProblems('export const A = () => <b style={{ color: "var(--coral-text)" }}>x</b>;', 'a.jsx').length, 1);
  assert.equal(scriptProblems("export const B = () => <b style={{ fontFamily: 'Nekst' }}>x</b>;", 'b.jsx').length, 1);
  assert.equal(scriptProblems("export const c = { fill: '#FF6F5C' };", 'c.js').length, 1);
  assert.equal(scriptProblems('export const d = (t) => t.colours.coral;', 'd.js').length, 1);
  assert.deepEqual(scriptProblems('// Needs attention: no coral, Nekst only for the title.\nexport const e = <p className="hc-q--co">Needs attention</p>;', 'e.jsx'), []);
  // health-check.html's own <style>.
  assert.equal(fileProblems('health-check.html', '<style>html { background: #FF6F5C; }</style>').length, 1);
});

test('on screen: coral outside a mistake line fails, and so does Nekst on anything but a title', () => {
  assert.ok(isCoral('rgb(255, 111, 92)'));
  assert.ok(isCoral('rgb(194, 65, 46)')); // the light mistake colour
  assert.ok(isCoral('rgb(255, 189, 158)')); // the older soft coral
  assert.ok(!isCoral('rgb(95, 239, 187)')); // mint
  assert.ok(!isCoral('rgb(11, 122, 82)'));
  assert.ok(!isCoral('rgb(0, 0, 0)'));
  assert.ok(!isCoral('rgb(90, 90, 88)'));
  assert.ok(!isCoral('rgba(255, 111, 92, 0)')); // nothing drawn
  const items = [
    { what: 'ds-btn “Next”', colours: [['background', 'rgb(255, 111, 92)']], font: 'DM Sans', text: true },
    { what: 'ds-error “Type your objective”', colours: [['color', 'rgb(194, 65, 46)']], font: 'DM Sans', text: true, mistake: true },
    { what: 'ds-guide-label “HEALTH CHECK”', colours: [['color', 'rgb(90, 90, 88)']], font: 'Nekst', text: true },
    { what: 'hc-out-t1 “STRATEGIC ALIGNMENT”', colours: [['color', 'rgb(0, 0, 0)']], font: 'Nekst', text: true, title: true },
    { what: 'hc-dot-ring', colours: [['stroke', 'rgb(255, 189, 158)']], font: null },
  ];
  assert.deepEqual(paintProblems(items), [
    'ds-btn “Next”: background rgb(255, 111, 92) is coral, outside a mistake line',
    'ds-guide-label “HEALTH CHECK”: Nekst outside a page title',
    'hc-dot-ring: stroke rgb(255, 189, 158) is coral, outside a mistake line',
  ]);
});

test('the Health Check\'s own files: no coral but a mistake line, Nekst only for page titles', () => {
  const files = hcFiles();
  // Both Health Checks, their shared parts and the PDF are read.
  for (const f of ['health-check.html', 'src/health-check/outside.css', 'src/pages/healthCheck/healthCheck.css', 'src/pages/healthCheckInside/inside.css', 'src/lib/pdf/docs/healthCheck.js', 'src/health-check/HealthCheckPage.jsx', 'src/pages/healthCheckInside/HealthCheckInside.jsx']) {
    assert.ok(files.includes(f), f);
  }
  assert.deepEqual(healthCheckStyleProblems(files), []);
});

test('the build runs the check', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.build, /node scripts\/check-health-check-style\.mjs && /);
  assert.ok(pkg.scripts.build.indexOf('check-health-check-style') < pkg.scripts.build.indexOf('vite build'));
});

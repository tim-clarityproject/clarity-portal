// B546 (NEXT.md 11 Dec 01:22, answer 9): every summary page's toast keeps a toast with Undo showing (`keepUndo`), the
// Time audit and B333's tools alike: the summary's "Added to Fri 11 Dec." or "Saved" never covers the to-do's own toast
// with its Undo. Every arrival toast (navigate with state: { toast }) and every summary's "Save my edit" "Saved" passes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../src/', import.meta.url).pathname;
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(jsx?|mjs)$/.test(name)) files.push(p);
  }
})(root);
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const SUMMARY_PAGES = [
  'pages/StopDoingAuditSummary.jsx', // the Time audit
  'pages/ToughConversationSummary.jsx', // Give difficult feedback (B333)
  'pages/MeetingSummary.jsx', // Meeting planner (B333)
  'pages/InversionThinkingSummary.jsx', // Pre-mortem (B333)
  'pages/IfThenPlanningSummary.jsx', // Pressure plan (B333)
  'pages/DailyPlanSummary.jsx',
  'pages/ReviewSummary.jsx',
  'pages/ReviewPlanSummary.jsx',
  'pages/MissionProgressReviewDetail.jsx',
  'pages/DailyJournals.jsx',
  'pages/MyPlans.jsx',
  'pages/MyReviews.jsx',
  'pages/PersonalOperatingPlan.jsx',
  'pages/hubs/HubPage.jsx',
  'pages/performance/PerformanceSprint.jsx',
  'pages/performance/PerformancePlan.jsx',
];

test('B546: each summary page’s arrival toast keeps Undo', () => {
  for (const rel of SUMMARY_PAGES) {
    assert.match(read(rel), /toast\.show\(location\.state\.toast, \{ keepUndo: true \}\)/, rel);
  }
  assert.match(read('pages/wheelOfLife/useArrivalToast.js'), /showToast\(location\.state\.toast, \{ keepUndo: true \}\)/);
});

test('B546: no arrival toast anywhere in src leaves keepUndo out', () => {
  const bare = [];
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/(?:toast\.show|showToast)\(location\.state\.toast([^)]*)\)/g)) {
      if (!/keepUndo: true/.test(m[1])) bare.push(f.slice(root.length));
    }
  }
  assert.deepEqual(bare, []);
});

test('B546: the summaries’ "Save my edit" says "Saved" with keepUndo (Prepare, After action, Get unstuck, Emotional wash, Peak moments, guest tools)', () => {
  for (const rel of ['pages/prepareConversation/PrepareConversation.jsx', 'pages/afterAction/AfterActionReview.jsx', 'pages/getUnstuck/GetUnstuck.jsx', 'pages/emotionalWash/EmotionalWash.jsx', 'pages/guest/GuestLink.jsx']) {
    assert.match(read(rel), /toast\.show\('Saved', \{ keepUndo: true \}\)/, rel);
  }
  assert.match(read('pages/peakMoments/PeakMoments.jsx'), /'Saved', \{ keepUndo: true \}\)/);
});

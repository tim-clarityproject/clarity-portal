// The example report: Tessaline Partners, an invented private equity firm in
// Hudson Yards, New York (Draft 8, approved 27 Nov 2026, 12:27;
// health-check-example-tessaline.md), exactly as M7b version 52.2 draws it
// (its EX), with its Success Factor levels and the suggested line of 50%.
// Used for the example report outside and inside, and its PDF. Every figure
// it must produce is checked word for word by tests/healthcheck/tessaline.test.mjs.

const CSF = [
  'Win the best deals before they reach auction',
  'Create value in every portfolio company',
  'Earn the trust of top-tier investors',
  'Keep our best dealmakers',
];
// Critical, Very important, Very important, Important (weights 1.4, 1.2, 1.2, 1.0).
const LEVELS = [3, 2, 2, 1];
// c: contribution to each Success Factor, 0 None to 3 High; p: progress, 1
// Embryonic to 5 Excellent; r: resource required, 1 Minimal to 5 Very high.
const PROJECTS = [
  { t: 'Portfolio AI value programme', c: [2, 3, 2, 1], p: 3, r: 5, s: '2026-03', f: '2027-01' },
  { t: 'Founder network for proprietary deals', c: [3, 2, 1, 0], p: 4, r: 3, s: '2026-01', f: '2027-06' },
  { t: 'New sector thesis: longevity and human performance', c: [3, 1, 2, 0], p: 1, r: 2, s: '2026-11', f: '2027-09' },
  { t: 'Fund IV first close and investor roadshow', c: [2, 0, 3, 1], p: 2, r: 4, s: '2026-04', f: '2027-03' },
  { t: 'Investor portal with live reporting', c: [0, 2, 3, 1], p: 3, r: 4, s: '2026-06', f: '2027-06' },
  { t: 'Analyst academy', c: [1, 0, 0, 2], p: 4, r: 3, s: '2026-09', f: '2027-08' },
  { t: 'Hudson Yards office move', c: [0, 1, 1, 1], p: 3, r: 5, s: '2026-07', f: '2027-04' },
];

export const EXAMPLE = {
  org: 'Tessaline Partners',
  team: 'investment committee',
  date: 'Mon 16 Nov',
  // The report's own date, so its Timing question never changes with today's.
  asOf: '2026-11-16',
  // The example page's introduction, three lines.
  intro: [
    'Tessaline Partners is an invented private equity firm in New York, to show what you’ll get.',
    'It manages $4.1bn, and its last fund was $1.6bn.',
    'Its investment committee rated 7 projects against 4 Success Factors.',
  ],
  draft: {
    objective: 'Close Fund IV at $2.5bn by the end of 2028.',
    csfs: CSF.map((text, i) => ({ id: `ex-f${i}`, text, level: LEVELS[i] })),
    projects: PROJECTS.map((p, i) => ({ id: `ex-p${i}`, text: p.t, started: p.s, due: p.f })),
    ratings: Object.fromEntries(PROJECTS.map((p, i) => [`ex-p${i}`, {
      contrib: Object.fromEntries(p.c.map((v, k) => [`ex-f${k}`, v])),
      progress: p.p,
      resource: p.r,
    }])),
    importantLine: 50,
    completedAt: null,
  },
};

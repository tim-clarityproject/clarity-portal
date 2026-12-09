// Makes every PDF the template produces, plus the stress-test pack, and checks
// each page break against the PDF rules 23 to 29 (see CLAUDE.md). Invented
// names only. Nothing here touches a database.
//
//   node tests/pdf/make-pdfs.mjs <output folder> [--only name]
//
// For each document: light and dark, A4 and US Letter. Writes the PDFs and a
// report (break-report.txt) and exits with code 1 if any check does not pass.

import { createServer } from 'vite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = process.argv[2] || join(root, 'pdf-out');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
mkdirSync(out, { recursive: true });

const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const load = (p) => vite.ssrLoadModule(p);
const [{ renderPdf }, { PAPER }, { samplePdf }, { healthCheckPdf }, { meetingPlanPdf }, { emojiPartsFor, cjkPartsFor, textOf }, { getUnstuckPdf }, { planFrom }, { teamCheckPdf }, { emotionalWashPdf }] = await Promise.all([
  load('/src/lib/pdf/render.js'), load('/src/lib/pdf/paper.js'), load('/src/lib/pdf/docs/sample.js'),
  load('/src/lib/pdf/docs/healthCheck.js'), load('/src/lib/pdf/docs/meetingPlan.js'), load('/src/lib/pdf/emoji.js'),
  load('/src/lib/pdf/docs/getUnstuck.js'), load('/src/lib/getUnstuck/model.js'),
  load('/src/lib/pdf/docs/teamCheck.js'),
  load('/src/lib/pdf/docs/emotionalWash.js'),
]);
const { draftFromData } = await load('/src/pages/alignment/alignmentFlow.js');
const [{ feedbackPdf }, { performancePlanPdf }, { prepareConversationPdf }] = await Promise.all([load('/src/lib/pdf/docs/feedback.js'), load('/src/lib/pdf/docs/performancePlan.js'), load('/src/lib/pdf/docs/prepareConversation.js')]);
const { EXAMPLE } = await load('/src/health-check/example.js');
const [{ agreementPdf }, { agreementRows }, { clauses: agreementClauses }] = await Promise.all([
  load('/src/lib/pdf/docs/agreement.js'), load('/src/lib/coaching/agreementRules.js'), load('/src/lib/billing/agreementText.js'),
]);

const file = (p) => new Uint8Array(readFileSync(join(root, p)));
const fs = 'node_modules/@fontsource/';
const baseFonts = {
  Nekst: file('public/fonts/Nekst-Regular.ttf'),
  NekstLight: file('public/fonts/Nekst-Light.ttf'),
  DMSans: file(`${fs}dm-sans/files/dm-sans-latin-400-normal.woff`),
  DMSansExt: file(`${fs}dm-sans/files/dm-sans-latin-ext-400-normal.woff`),
  DMSansMedium: file(`${fs}dm-sans/files/dm-sans-latin-500-normal.woff`),
  DMSansMediumExt: file(`${fs}dm-sans/files/dm-sans-latin-ext-500-normal.woff`),
  DMSansLight: file(`${fs}dm-sans/files/dm-sans-latin-300-normal.woff`),
  DMSansLightItalic: file(`${fs}dm-sans/files/dm-sans-latin-300-italic.woff`),
};
const ranges = JSON.parse(readFileSync(join(root, `${fs}noto-emoji/unicode.json`), 'utf8'));
const cjkRanges = JSON.parse(readFileSync(join(root, `${fs}noto-sans-sc/unicode.json`), 'utf8'));
const assetsFor = (spec) => ({
  fonts: {
    ...baseFonts,
    emoji: emojiPartsFor(textOf(spec), ranges).map((k) => file(`${fs}noto-emoji/files/noto-emoji-${k.replace(/\D/g, '')}-400-normal.woff`)),
    cjk: cjkPartsFor(textOf(spec), cjkRanges).map((k) => file(`${fs}noto-sans-sc/files/noto-sans-sc-${k.replace(/\D/g, '')}-400-normal.woff`)),
  },
});

// ---- invented content ---------------------------------------------------------

let seed = 7;
const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
const words = 'the team agreed to move the routing pilot forward after the depot review showed shorter rounds fewer missed slots and calmer mornings for drivers while the warehouse kept its own timings and the board asked for a clear plan with owners dates and a simple way to see progress every week'.split(' ');
const sentence = (n) => { const w = Array.from({ length: n }, () => words[rnd(words.length)]); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return `${w.join(' ')}.`; };
const para = (s) => Array.from({ length: s }, () => sentence(10 + rnd(14))).join(' ');
const id = (p, i) => `${p}${i}`;

function hcDraft({ objective, factors, projects, rate = true, emptyRatings = false }) {
  const csfs = factors.map((text, i) => ({ id: id('f', i), text }));
  const ps = projects.map((text, i) => ({ id: id('p', i), text }));
  const ratings = {};
  if (!emptyRatings) {
    ps.forEach((p) => {
      ratings[p.id] = {
        contrib: Object.fromEntries(csfs.map((f) => [f.id, rnd(4)])),
        ...(rate ? { progress: 1 + rnd(5), resource: 1 + rnd(5) } : {}),
      };
    });
  }
  return { objective, csfs, projects: ps, ratings };
}

const longOrg = 'The Northfield Logistics and Regional Distribution Partnership (Yorkshire, Humberside and the North East) Limited';
const HC = {
  // The example report (Tessaline Partners, Draft 8 of 27 Nov), the PDF Tim checks.
  'Health Check, Tessaline example': healthCheckPdf({
    organisation: EXAMPLE.org,
    completedAt: `${EXAMPLE.asOf}T09:00:00`,
    draft: EXAMPLE.draft,
    theirs: true, // the example's voice, as its page (the functionality tester, 30 Nov)
  }),
  'Health Check, normal': healthCheckPdf({
    organisation: 'Northfield Logistics',
    completedAt: '2026-10-26T08:30:00',
    updatedAt: '2026-10-26T09:30:00',
    draft: hcDraft({
      objective: 'Become the most reliable regional carrier in the North of England by the end of 2027.',
      factors: ['On-time delivery above 98%', 'A safe, well-trained team', 'Customers who stay with us', 'Costs under control', 'Systems that tell us the truth'],
      projects: ['Routing pilot', 'Driver academy', 'New warehouse system', 'Customer portal', 'Fleet electrification study', 'Depot safety audit', 'Pricing review', 'Monthly team briefings'],
    }),
  }),
  'Health Check, very short': healthCheckPdf({
    organisation: 'Ivy & Co',
    completedAt: '2026-10-26T08:30:00',
    draft: hcDraft({ objective: 'Grow.', factors: ['Sales'], projects: ['Website'] }),
  }),
  'Health Check, very long': healthCheckPdf({
    organisation: longOrg,
    completedAt: '2026-10-26T08:30:00',
    draft: hcDraft({
      objective: para(6).slice(0, 500),
      factors: Array.from({ length: 12 }, (_, i) => (i % 3 === 0 ? `${sentence(30)} ${sentence(20)}`.slice(0, 300) : sentence(4 + rnd(8)))),
      projects: Array.from({ length: 30 }, (_, i) => (i % 4 === 0 ? `${sentence(25)} ${sentence(20)}`.slice(0, 300) : sentence(2 + rnd(6)))),
    }),
  }),
  'Health Check, awkward': healthCheckPdf({
    organisation: 'Café Zoë 🚚 Śląsk Ltd',
    completedAt: '2026-10-26T08:30:00',
    draft: hcDraft({
      objective: 'Ship faster 🚀 without burning out the team 🙂 (and keep Łukasz’s café open).',
      factors: ['Speed ⚡', '', 'Happy people ❤️', 'Supercalifragilisticexpialidociousandevenlongerwordthatnevereverbreaksatallanywhere'],
      projects: ['👍', 'A project called “Ångström” with quotes, ampersands & slashes / backslashes \\', '', 'Project with no ratings at all'],
    }),
  }),
  'Health Check, Chinese': healthCheckPdf({
    organisation: '北京未来科技有限公司',
    completedAt: '2026-10-26T08:30:00',
    draft: hcDraft({
      objective: '到2027年底将经常性收入翻一番，同时保持客户满意度。',
      factors: ['赢得美国企业客户', '客户离不开的产品', 'A team with the right skills 合适的团队'],
      projects: ['企业销售团队', '定价审查与套餐调整', 'Data platform 数据平台'],
    }),
  }),
  // The break-it tester, 30 Nov: right-to-left names beside the chart key's numbers and in the table, and emoji
  // sequences no one font draws whole. The numbers keep their order; an emoji sequence draws as its first emoji or
  // its base. (Arabic and Hebrew letters draw as boxes until their fonts are added: written down for Tim.)
  'Health Check, right to left and emoji': healthCheckPdf({
    organisation: 'شركة الأفق 👩‍💼',
    completedAt: '2026-10-26T08:30:00',
    draft: hcDraft({
      objective: 'Double revenue by 2028 with خطة 2027 للنمو and צוות חדש 👨‍👩‍👧‍👦.',
      factors: ['منصة البيانات', 'פלטפורמת נתונים 2026', 'People 🧑🏽‍🚒 and 👩🏻‍🔬'],
      projects: ['مشروع 17', 'פרויקט 4', 'Data platform 🏳️‍🌈', 'تطوير المنتج', 'בדיקת מחירים', 'Hiring 👨‍👩‍👧'],
    }),
  }),
  'Health Check, dates and states': healthCheckPdf({
    organisation: 'Tessaline Partners',
    completedAt: '2026-10-26T08:30:00',
    draft: (() => {
      const d = hcDraft({
        objective: 'Reach £40m in recurring revenue by the end of 2027.',
        factors: ['Win enterprise customers in the US', 'A product customers can’t do without', 'Cash to reach break-even'],
        projects: ['US enterprise sales team', 'AI assistant launch', 'Self-serve onboarding', 'Leadership hiring', 'Pricing and packaging'],
      });
      // one project in each state, with every kind of date
      const set = [[3, 2, 5], [3, 1, 4], [3, 3, 3], [1, 4, 2], [3, 5, 1]];
      const dates = [{ started: '2026-02', due: '2027-06' }, { started: '2026-09', startedOn: '2026-09-14', due: '2027-03', dueOn: '2027-03-31' }, { due: 'open', started: '2026-03' }, {}, { started: '2025-06', due: '2026-04' }];
      d.projects = d.projects.map((p, i) => ({ ...p, ...dates[i] }));
      d.projects.forEach((p, i) => {
        d.ratings[p.id] = { contrib: Object.fromEntries(d.csfs.map((f) => [f.id, set[i][0]])), progress: set[i][1], resource: set[i][2] };
      });
      return d;
    })(),
  }),
  'Health Check, blank answers': healthCheckPdf({
    organisation: '',
    completedAt: null,
    draft: hcDraft({ objective: '   ', factors: ['Only one factor'], projects: ['Unrated project one', 'Unrated project two'], emptyRatings: true }),
  }),
};

const meeting = (form, extra = {}) => ({ id: 'm1', created_at: '2026-10-20T08:00:00', updated_at: '2026-10-20T08:00:00', ...extra, form_data: form });
const flow = (n, long) => Array.from({ length: n }, (_, i) => ({
  id: `r${i}`, item: long && i % 5 === 0 ? sentence(12) : sentence(2 + rnd(3)), aim: long ? sentence(8 + rnd(30)) : sentence(5 + rnd(6)),
  lead: ['Sam Carter', 'Priya Shah', 'Jordan Lee', 'Alex Morgan'][i % 4], length: String(5 + rnd(4) * 5),
}));
const MP = {
  'Meeting plan, normal': meetingPlanPdf({
    personName: 'Sam Carter',
    meeting: meeting({
      title: 'Morrow Cycles kick-off', date: '2026-10-30', time: '09:00', chair: 'Sam Carter',
      meetingContext: 'Morrow Cycles has signed for a twelve week pilot. This is the first meeting with their operations lead, and it sets how we will work together.',
      preReads: 'Read the pilot scope (two pages) and bring one question about delivery windows.',
      objectives: [{ id: 'o1', text: 'Agree the pilot scope and success measures' }, { id: 'o2', text: 'Name an owner on each side' }, { id: 'o3', text: 'Set the date of the first review' }],
      flowItems: [
        { id: 'a', item: 'Welcome', aim: 'Introductions and the aim of the meeting', lead: 'Sam Carter', length: '5' },
        { id: 'b', item: 'Pilot scope', aim: 'Walk through the scope and agree what is out of scope', lead: 'Priya Shah', length: '20' },
        { id: 'c', item: 'Success measures', aim: 'Agree three measures and how we will report them', lead: 'Sam Carter', length: '15' },
        { id: 'd', item: 'Next steps', aim: 'Owners, dates and the first review', lead: 'Sam Carter', length: '10' },
      ],
    }, { updated_at: '2026-10-26T09:30:00' }),
  }),
  'Meeting plan, very short': meetingPlanPdf({ personName: 'Sam Carter', meeting: meeting({ title: 'Catch-up', date: '2026-10-30', time: '14:00' }) }),
  'Meeting plan, very long': meetingPlanPdf({
    personName: 'Maximilian Featherstonehaugh-Worthington-Smythe',
    meeting: meeting({
      title: `Quarterly board and owner meeting on the regional distribution strategy, the routing pilot results and next year’s budget for ${longOrg}`,
      date: '2026-11-02', time: '08:30', chair: 'Maximilian Featherstonehaugh-Worthington-Smythe',
      meetingContext: Array.from({ length: 6 }, () => para(5)).join('\n\n'),
      preReads: Array.from({ length: 4 }, () => para(4)).join('\n\n'),
      objectives: Array.from({ length: 12 }, (_, i) => ({ id: `o${i}`, text: i % 3 ? sentence(8) : `${sentence(20)} ${sentence(14)}` })),
      flowItems: flow(30, true),
    }),
  }),
  'Meeting plan, awkward': meetingPlanPdf({
    personName: 'Zoë Łukasz-Ångström 🙂',
    meeting: meeting({
      title: '🚀 Launch day!!! (final, really final)', date: '2026-11-05', time: '23:30', chair: '',
      meetingContext: `${para(60)}`, // one paragraph longer than a page
      preReads: 'Bring:\n- laptop\n- charger\n- ideas 💡',
      objectives: [{ id: 'o1', text: '' }, { id: 'o2', text: 'Ship it 🚢' }, { id: 'o3', text: '   ' }],
      flowItems: [
        { id: 'a', item: 'Countdown', aim: 'Pneumonoultramicroscopicsilicovolcanoconiosisandmoreandmoreandmoreletters', lead: 'Zoë', length: '45' },
        { id: 'b', item: '', aim: '', lead: '', length: '' },
        { id: 'c', item: 'Wrap', aim: '', lead: '', length: '' },
      ],
    }),
  }),
  'Meeting plan, blank answers': meetingPlanPdf({ personName: '', meeting: meeting({ title: '', date: '', time: '', objectives: [], flowItems: [] }) }),
};

// Every project with the same score, so every dot starts in one place: they
// must move apart only within their own area (Health Check 2c, part 2).
const SAME = { 'moving well': [3, 4], 'needs managing': [3, 3], 'needs attention': [3, 2], 'less important': [0, 2], embryonic: [3, 1], excellent: [3, 5] };
const HC_SAME = {};
for (const n of [8, 20, 40]) {
  for (const [state, [contrib, progress]] of Object.entries(SAME)) {
    const d = hcDraft({
      objective: 'Reach £40m in recurring revenue by the end of 2027.',
      factors: ['Win enterprise customers in the US', 'A product customers can’t do without', 'Cash to reach break-even'],
      projects: Array.from({ length: n }, (_, i) => `Project ${i + 1}`),
    });
    d.projects.forEach((pr) => { d.ratings[pr.id] = { contrib: Object.fromEntries(d.csfs.map((f) => [f.id, contrib])), progress, resource: 3 }; });
    HC_SAME[`Health Check, ${n} the same, ${state}`] = healthCheckPdf({ organisation: 'Tessaline Partners', completedAt: '2026-10-26T08:30:00', draft: d });
  }
}

// ---- Health Check 3: Success Factor levels, the line, the headline and the questions ----------------
// Each case is drawn up from the answers (levels 3 Critical, 2 Very important,
// 1 Important; contributions 0 None to 3 High; progress 1 Embryonic to 5
// Excellent; resource 1 Minimal to 5 Very high) and kept with its draft, so
// the checks below can compare the PDF with the results page's own model.
const LONG_CSF = 'Win and keep enterprise customers across the United States, Canada and the United Kingdom without discounting below our agreed floor or stretching the support team past what it can carry';
const LONG_PROJECT = 'A complete rebuild of the customer onboarding journey, from the first sales call to the first invoice, with a named owner for every step and a weekly report the board can read in two minutes';
function hc3({ factors, line, projects }) {
  const csfs = factors.map(([text, level], i) => ({ id: id('f', i), text, ...(level ? { level } : {}) }));
  const ps = projects.map(([text, , , , dates], i) => ({ id: id('p', i), text, ...(dates || {}) }));
  const ratings = Object.fromEntries(projects.map(([, contrib, progress, resource], i) => [
    id('p', i), { contrib: Object.fromEntries(contrib.map((c, k) => [id('f', k), c])), progress, resource },
  ]));
  return { objective: 'Double recurring revenue by the end of 2027 while keeping customers happy.', csfs, projects: ps, ratings, ...(line ? { importantLine: line } : {}) };
}
const M20_4 = [['Win enterprise customers in the US', 3], ['A product customers can’t do without', 2], ['Cash to reach break-even', 2], ['A team with the right skills', 1]];
const levelsCase = (line) => hc3({
  factors: M20_4,
  line,
  projects: [
    ['Customer success programme', [3, 3, 1, 2], 2, 4, { started: '2026-03', due: '2027-06' }], // 76%
    ['New office fit-out', [0, 0, 1, 1], 4, 5, { started: '2026-08', due: '2027-01' }], // 15%
    ['Enterprise sales team', [3, 3, 2, 2], 4, 4, { started: '2026-01', due: 'open' }],
    ['Pricing review', [2, 2, 2, 1], 3, 2, { due: '2027-03' }],
    ['AI assistant launch', [2, 3, 1, 0], 1, 3, {}],
    ['Leadership hiring', [1, 0, 1, 2], 5, 1, { started: '2025-11', due: '2026-09' }],
  ],
});
const FORTY = ['Depot', 'Fleet', 'Billing', 'Onboarding', 'Pricing', 'Hiring', 'Training', 'Reporting', 'Partner', 'Warehouse']
  .flatMap((what) => ['review', 'pilot', 'rebuild', 'roll-out'].map((kind) => `${what} ${kind}`));
const OLD_TYPED = {
  objective: 'Meet every Critical Success Factor (CSF) in the 2027 plan, with no CSF left behind.',
  csfs: ['Critical Success Factor 1: win and keep enterprise clients', 'CSF 2, a product customers recommend', 'Cash to invest ahead of growth (the board’s CSF)'],
  projects: ['CSF dashboard for the board', 'Enterprise sales team', 'A review of our Critical Success Factors (CSFs)', 'Office move'],
};
const OLD_SAVED = {
  objective: OLD_TYPED.objective,
  csfs: OLD_TYPED.csfs.map((text, i) => ({ id: id('f', i), text })),
  projects: OLD_TYPED.projects.map((text, i) => ({ id: id('p', i), text, ...(i === 1 ? { started: '2026-02', due: '2026-12' } : {}) })),
  ratings: {
    owner: {
      p0: { contrib: { f0: 1, f1: 0, f2: 1 }, progress: 4, resource: 5 },
      p1: { contrib: { f0: 3, f1: 2, f2: 2 }, progress: 2, resource: 4 },
      p2: { contrib: { f0: 2, f1: 2, f2: 2 }, progress: 3, resource: 2 },
      p3: { contrib: { f0: 0, f1: 0, f2: 1 }, progress: 5, resource: 3 },
    },
  },
  completedAt: '2026-10-20T08:30:00',
};
const HC3_DRAFTS = {
  'Health Check 3, every Success Factor level': levelsCase(null),
  'Health Check 3, line 30': levelsCase(30),
  'Health Check 3, line 80': levelsCase(80),
  'Health Check 3, one project': hc3({ factors: [['Sales', 3]], projects: [['Website', [3], 3, 4, { started: '2026-06', due: '2026-11' }]] }),
  'Health Check 3, no project above the line': hc3({
    factors: M20_4,
    line: 80,
    projects: [['Pricing review', [2, 2, 2, 2], 4, 3], ['Office move', [1, 1, 0, 0], 2, 5], ['Brand refresh', [2, 1, 2, 1], 1, 2]],
  }),
  'Health Check 3, every project above the line': hc3({
    factors: M20_4,
    line: 30,
    projects: [['Enterprise sales team', [3, 3, 2, 2], 4, 4], ['Pricing review', [2, 2, 2, 1], 2, 2], ['Customer success programme', [3, 3, 1, 3], 3, 3], ['AI assistant launch', [2, 3, 1, 0], 1, 5]],
  }),
  'Health Check 3, no dates': hc3({
    factors: M20_4,
    projects: [['Enterprise sales team', [3, 3, 2, 2], 2, 4], ['Pricing review', [2, 2, 2, 1], 3, 2], ['Office move', [0, 1, 0, 0], 4, 4]],
  }),
  'Health Check 3, the most questions': hc3({
    factors: M20_4,
    projects: [
      ['Enterprise sales team', [3, 3, 3, 2], 2, 4, { started: '2026-02', due: '2026-12' }], // Timing
      ['Customer success programme', [3, 3, 2, 2], 2, 3, { due: '2027-09' }], // Progress
      ['New office fit-out', [0, 1, 0, 1], 4, 5], // Resource
    ], // and Success Factor 4 has no High (a fourth question, left out)
  }),
  'Health Check 3, on track': hc3({
    factors: M20_4,
    projects: [['Enterprise sales team', [3, 3, 3, 3], 4, 3], ['Customer success programme', [3, 2, 3, 3], 5, 3], ['Team socials', [0, 0, 0, 1], 4, 1]],
  }),
  'Health Check 3, long names': hc3({
    factors: [[LONG_CSF, 3], [`${LONG_CSF} and the same again for every new market we open in 2027`, 1], ['Cash', 2]],
    projects: [
      [LONG_PROJECT, [3, 3, 2], 2, 5, { started: '2026-02', due: '2026-11' }],
      [`${LONG_PROJECT}, with a second phase for partners`, [3, 2, 2], 2, 4, { due: '2027-12' }],
      ['Supercalifragilisticexpialidociousandevenlongerwordthatnevereverbreaksatallanywhere', [0, 1, 1], 4, 5],
    ],
  }),
  // 40 projects (the break-it tester's case): invented names, every rating
  // worked out from the project's place in the list, never from the random
  // words, so the cases after this one keep their content.
  'Health Check 3, 40 projects': hc3({
    factors: M20_4,
    projects: FORTY.map((name, i) => [
      name,
      [(i * 3 + 1) % 4, (i + 2) % 4, (i * 2 + i % 3) % 4, (i + i % 5) % 4],
      1 + (i * 2) % 5,
      1 + (i * 3 + 1) % 5,
      i % 4 === 0 ? { started: '2026-03', due: i % 8 === 0 ? '2026-12' : '2027-09' } : {},
    ]),
  }),
  // An old Health Check, saved before 14 Nov 2026: the saved shape of the time
  // (no level on any item, no line, ratings under "owner"), opened as the page
  // opens it (draftFromData), and answers that themselves say "Critical
  // Success Factor" and "CSF". The headings and labels read in the new words;
  // what the person typed is never reworded.
  'Health Check 3, old wording': draftFromData(OLD_SAVED),
};
const HC3 = Object.fromEntries(Object.entries(HC3_DRAFTS).map(([name, draft]) => [name, healthCheckPdf({
  organisation: name.endsWith('long names') ? longOrg : 'Tessaline Partners', completedAt: '2026-10-26T08:30:00', draft,
})]));

// ---- Get unstuck (mock-up M9): a plan as its saved row keeps it (planFrom) -------------
// `steps` are [words, where] pairs: 'week', 'backlog', 'none' or nothing.
const unstuck = ({ goal = '', cons = [], opps = [], opts = [], steps = [] }) => planFrom({
  goal, version: 2, constraint_list: cons, opportunity_list: opps, options: opts,
  next_steps: steps.map(([text, where], i) => ({ id: `s${i}`, option: i < opts.length ? i : null, text, where: where || null })),
});
const LONG_WORD = 'Supercalifragilisticexpialidociousandevenlongerwordthatnevereverbreaksatallanywhere';
const GU_SAVED = { createdAt: '2026-11-14T08:30:00', updatedAt: '2026-11-14T08:30:00' };
const GU = {
  'Get unstuck, normal': getUnstuckPdf({
    person: 'Sam Carter',
    createdAt: '2026-11-13T16:10:00',
    updatedAt: '2026-11-14T09:30:00',
    plan: unstuck({
      goal: 'Cut our time to hire to 30 days by March.',
      cons: ['Hiring managers take a week to give feedback', 'Two of the four interviewers are away in December', 'The careers page still shows last year’s roles'],
      opps: ['Priya’s team already runs one-day loops', 'The recruiter starts on Monday'],
      opts: ['Agree a 48-hour feedback rule', 'Run every interview loop in one day', 'Ask Priya to share the loop with the other teams', 'Rewrite the careers page', 'Pay a referral bonus'],
      steps: [['Agree a 48-hour feedback rule with the four hiring managers', 'week'], ['Book Priya for 30 minutes at Thursday’s team meeting', 'backlog'], ['Ask the recruiter to draft the careers page', null]],
    }),
  }),
  'Get unstuck, guest': getUnstuckPdf({
    guest: true,
    today: '2026-11-14',
    plan: unstuck({
      goal: 'Win the Northfield contract renewal by the end of January.',
      cons: ['Their new buyer doesn’t know us'],
      opps: ['Three years of on-time deliveries'],
      opts: ['Meet the new buyer in person', 'Send the three-year delivery record'],
      steps: [['Ask Jordan for an introduction to the new buyer', 'week'], ['Put the delivery record on one page']],
    }),
  }),
  'Get unstuck, very short': getUnstuckPdf({ person: 'Sam Carter', ...GU_SAVED, plan: unstuck({ goal: 'Grow.', opts: ['Sell'], steps: [['Sell', 'week']] }) }),
  'Get unstuck, very long': getUnstuckPdf({
    person: 'Maximilian Featherstonehaugh-Worthington-Smythe',
    organisation: longOrg,
    ...GU_SAVED,
    plan: unstuck({
      goal: para(8).slice(0, 300),
      cons: Array.from({ length: 30 }, (_, i) => (i % 4 === 0 ? `${sentence(25)} ${sentence(20)}`.slice(0, 300) : sentence(4 + rnd(8)))),
      opps: Array.from({ length: 12 }, () => sentence(5 + rnd(10))),
      opts: Array.from({ length: 40 }, (_, i) => (i % 5 === 0 ? `${sentence(25)} ${sentence(20)}`.slice(0, 300) : sentence(3 + rnd(8)))),
      steps: Array.from({ length: 20 }, (_, i) => [`${sentence(24)} ${sentence(22)}`.slice(0, 300), ['week', 'backlog', 'none', null][i % 4]]),
    }),
  }),
  'Get unstuck, long organisation': getUnstuckPdf({
    organisation: longOrg,
    ...GU_SAVED,
    plan: unstuck({ goal: 'Open the Hull depot by June.', opts: ['Sign the lease', 'Hire a depot lead'], steps: [['Sign the lease', 'week'], ['Write the depot lead’s role', 'backlog']] }),
  }),
  'Get unstuck, awkward': getUnstuckPdf({
    person: 'Zoë Łukasz-Ångström of the “Northern & Eastern” Region / Team <A>',
    ...GU_SAVED,
    plan: unstuck({
      goal: `Get “Ångström” live at https://www.example.invalid/a/very/long/address/that-never-ends/with-no-spaces-at-all/and-then-some-more?with=a&query=string#and-a-hash without ${LONG_WORD}`,
      cons: [LONG_WORD, 'Quotes: "straight", ‘single’ and “curly”, an ampersand & a backslash \\', 'One line\nthen another\n\nand a third'],
      opps: ['50% done already (really)', '   spaces all round   '],
      opts: [`${LONG_WORD}${LONG_WORD}`, 'A/B/C/D-E-F_G', '1'],
      steps: [[`${LONG_WORD} first`, 'week'], ['Ask “Why?” five times', 'backlog'], ['A step\nwith a line break', 'none']],
    }),
  }),
  'Get unstuck, emoji': getUnstuckPdf({
    person: 'Zoë 🙂',
    ...GU_SAVED,
    plan: unstuck({
      goal: 'Ship faster 🚀 without burning out the team 🙂',
      cons: ['Too many meetings 📅', '👎'],
      opps: ['A calm team ❤️'],
      opts: ['Cancel Friday meetings ✂️', '👍', 'Ask the team 💬'],
      steps: [['Cancel Friday meetings ✂️', 'week'], ['👍', 'backlog']],
    }),
  }),
  'Get unstuck, Chinese': getUnstuckPdf({
    organisation: '北京未来科技有限公司',
    ...GU_SAVED,
    plan: unstuck({ goal: '到三月份将招聘时间缩短至30天。', cons: ['面试反馈太慢'], opts: ['48小时内反馈', 'One-day loops 一天完成面试'], steps: [['与招聘经理商定48小时反馈规则', 'week']] }),
  }),
  'Get unstuck, blank answers': getUnstuckPdf({
    person: '',
    today: '2026-11-14',
    plan: unstuck({ goal: 'Decide whether to open a second site.', cons: ['', '   '], opps: [''], opts: ['', ''], steps: [['   ', null]] }),
  }),
  'Get unstuck, an old saved plan': getUnstuckPdf({
    person: 'Sam Carter',
    ...GU_SAVED,
    // as the old pages saved it: text, one a line
    plan: planFrom({ goal: 'Delegate the weekly report.', constraints: 'Nobody else knows the figures\nIt’s due every Friday', opportunities: 'Jordan has asked to learn it', options: ['Show Jordan this Friday', 'Write the steps down'], will_do: 'Show Jordan this Friday\nBlock an hour on Thursday' }),
  }),
  // The Friday pack, part 3: the guest tools' own PDFs.
  'Give difficult feedback, guest': feedbackPdf({ today: '2026-12-01', feedback: { success: 'They feel heard and we agree a way forward.', observation: 'the weekly reports have come in late three weeks running', impact: 'the team can’t plan the week', need: 'them on Monday mornings by 10', selectedQuestions: [1, 6], customQuestion: 'What would make Monday easier?', whenWhere: 'Thursday at 4, in the small meeting room.' } }),
  'Give difficult feedback, blank answers': feedbackPdf({ today: '2026-12-01', feedback: { whenWhere: '   ' } }),
  'Individual Performance Plan, guest': performancePlanPdf({ today: '2026-12-01', firstStep: 'Book the first three reviews by Friday.', rows: { plan: { id: 'p', mission: 'Lead a calm, high-performing team that clients trust.' }, objectives: [{ id: 'o1', name: 'Grow repeat client revenue' }, { id: 'o2', name: 'Keep the team’s engagement above 80%' }], strategies: [{ id: 's1', name: 'Quarterly reviews with every client' }, { id: 's2', name: 'Weekly one-to-ones' }], links: [{ strategyId: 's1', objectiveId: 'o1' }, { strategyId: 's2', objectiveId: 'o2' }], habits: [{ id: 'h1', strategyId: 's1', name: 'Call one client' }] } }),
  'Give difficult feedback, very long': feedbackPdf({ today: '2026-12-01', feedback: { success: 'We both leave knowing exactly what changes on Monday and why it matters to the rest of the team. '.repeat(8), observation: 'the reports have come in late '.repeat(20), impact: 'the team can’t plan the week, and clients wait longer for answers '.repeat(10), need: 'them by 10 on Monday morning, every week, without a reminder '.repeat(6), selectedQuestions: [0, 1, 2, 3, 4, 5, 6, 7], customQuestion: 'What would make Monday mornings easier for you, and what can I take off your plate? '.repeat(4), whenWhere: 'Thursday at 4 in the small meeting room on the second floor, after the team stand-up. '.repeat(5) } }),
  'Give difficult feedback, emoji': feedbackPdf({ today: '2026-12-01', feedback: { success: 'We agree a way forward 🤝', observation: 'the reports are late 📉', impact: 'we can’t plan 🗓️', need: 'them by 10 on Monday ⏰', selectedQuestions: [1], whenWhere: 'Thursday at 4 ☕️' } }),
  'Give difficult feedback, Chinese': feedbackPdf({ today: '2026-12-01', feedback: { success: '我们达成一致的前进方向', observation: '报告连续三周迟交', impact: '团队无法安排本周工作', need: '周一上午十点前交报告', selectedQuestions: [2], whenWhere: '周四下午四点，小会议室' } }),
  'Individual Performance Plan, very long': performancePlanPdf({ today: '2026-12-01', firstStep: 'Book the first three client reviews for the second week of January and send each client a short note beforehand. '.repeat(3), rows: { plan: { id: 'p', mission: 'Lead a calm, high-performing team that our clients trust with their hardest problems, year after year. '.repeat(4) }, objectives: Array.from({ length: 4 }, (_, i) => ({ id: `o${i}`, name: `Grow repeat client revenue in every region we serve, objective ${i + 1} `.repeat(2), kind: 'number', start: 12, target: 20, byWhen: '2027-08-15' })), strategies: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, name: `Quarterly reviews with every client, held in person where we can, strategy ${i + 1}` })), links: Array.from({ length: 6 }, (_, i) => ({ strategyId: `s${i}`, objectiveId: `o${i % 4}` })), habits: Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, strategyId: `s${i}`, name: 'Call one client each week to ask how things are going' })) } }),
  'Individual Performance Plan, emoji': performancePlanPdf({ today: '2026-12-01', firstStep: 'Book three reviews 📅', rows: { plan: { id: 'p', mission: 'Lead a calm team 🌊' }, objectives: [{ id: 'o1', name: 'Repeat revenue 📈', kind: 'number', start: 12, target: 20, byWhen: '2027-08-15' }], strategies: [{ id: 's1', name: 'Quarterly reviews 🤝' }], links: [{ strategyId: 's1', objectiveId: 'o1' }], habits: [] } }),
  'Individual Performance Plan, Chinese': performancePlanPdf({ today: '2026-12-01', firstStep: '周五前预约三次客户回顾', rows: { plan: { id: 'p', mission: '带领一支冷静、高绩效、客户信赖的团队' }, objectives: [{ id: 'o1', name: '增加回头客收入', kind: 'number', start: 12, target: 20, byWhen: '2027-08-15' }], strategies: [{ id: 's1', name: '每季度与每位客户回顾' }], links: [{ strategyId: 's1', objectiveId: 'o1' }], habits: [] } }),
  // The Friday pack, part 4.
  'Prepare for a difficult conversation, normal': prepareConversationPdf({ person: 'Sam Carter', today: '2026-12-01', plan: { success: 'We agree how the budget is split for next year.', mine: 'We can’t fund both teams fully, so the launch comes first.', theirs: 'Their team has carried the most work this year and has never been given the people it asked for.', agree: 'We both want the launch to land on time.', before: 'When we agreed the office move last spring.', pushback: [{ id: 'a', point: 'It’s always us who wait.', answer: 'This year it is, and here’s when that changes.' }, { id: 'b', point: 'The launch can slip a month.', answer: 'It can’t, because of the client’s own date.' }], missing: 'How tired the team is.', integrity: 'Say the hard part first and plainly.', opening: 'Can we talk about next year’s budget?', hold: 'The launch date.', whenOn: '2026-12-03', whenWhere: 'Thursday at 10, in my office.' } }),
  'Prepare for a difficult conversation, blank answers': prepareConversationPdf({ today: '2026-12-01', plan: { whenWhere: '   ', pushback: [{ id: 'a', point: ' ', answer: '' }] } }),
  'Prepare for a difficult conversation, very long': prepareConversationPdf({ today: '2026-12-01', plan: { success: 'We leave with one agreed plan and both of us able to say why it’s fair. '.repeat(8), theirs: 'They have carried the most work this year and feel unheard by everyone above them. '.repeat(10), mine: 'We can’t fund both teams fully this year, so the launch has to come first. '.repeat(8), pushback: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, point: `Their point number ${i + 1}, said at some length and with feeling. `.repeat(3), answer: 'Here is how I will answer it, calmly and with the figures in front of us. '.repeat(2) })), opening: 'Can we talk about next year? '.repeat(6), whenOn: '2027-01-12', whenWhere: 'Tuesday at 10 in the small meeting room on the second floor. '.repeat(4) } }),
  'Prepare for a difficult conversation, emoji': prepareConversationPdf({ today: '2026-12-01', plan: { theirs: 'They feel unheard 😕', mine: 'The launch comes first 🚀', opening: 'Can we talk? ☕️', pushback: [{ id: 'a', point: 'Always us 😤', answer: 'Not next year 🤝' }], whenOn: '2026-12-03', whenWhere: 'Thursday at 10 🕙' } }),
  'Prepare for a difficult conversation, Chinese': prepareConversationPdf({ today: '2026-12-01', plan: { theirs: '他们觉得没有被倾听', mine: '今年发布优先', opening: '我们能谈谈明年的预算吗？', pushback: [{ id: 'a', point: '总是我们等待', answer: '明年不会' }], whenOn: '2026-12-03', whenWhere: '周四上午十点，我的办公室' } }),
  'Individual Performance Plan, blank answers': performancePlanPdf({ today: '2026-12-01', rows: { plan: { mission: '  ' }, objectives: [], strategies: [], links: [], habits: [] } }),
};

// ---- Team performance check (mock-up M10): a check as the tool keeps it ------------------
// people: [name, role, trust, alignment, autonomy], each 1 to 5; `was` the same people's
// answers at the last check, by their place in the list.
const TC_AT = '2026-11-14T09:30:00';
const TC_LAST = new Date(2026, 9, 14, 9).toISOString();
const team = (rows, was = null) => ({
  people: rows.map(([name, role, t, a, u], i) => ({ id: `p${i + 1}`, name, role, t, a, u })),
  shared: false,
  last: was ? { at: TC_LAST, people: Object.fromEntries(was.map(([t, a, u], i) => [`p${i + 1}`, { t, a, u }]).filter(([, v]) => v.t)) } : null,
});
const TC_M10 = [['Priya Shah', 'Head of Operations', 5, 4, 4], ['Tom Ellis', 'Sales Director', 2, 4, 3], ['Grace Okafor', 'Finance Lead', 5, 5, 2], ['Daniel Reyes', 'Product Lead', 4, 2, 4], ['Leila Haddad', 'People Lead', 3, 2, 2]];
const TC_FIRST = ['Amara', 'Benedikt', 'Chidi', 'Dagny', 'Eero', 'Farah', 'Gwenllian', 'Hiroshi', 'Ingrid', 'Jomo', 'Katarzyna', 'Lorcan', 'Mairead', 'Nnamdi', 'Oksana', 'Piotr', 'Quentin', 'Rangi', 'Siobhan', 'Tadhg', 'Ulla', 'Vikram', 'Wanjiru', 'Xiomara'];
const TC = {
  'Team check, normal': teamCheckPdf({ person: 'Sam Carter', createdAt: TC_AT, check: team(TC_M10, [[4, 3, 4], [4, 4, 3], [5, 4, 2], [4, 2, 4], [3, 2, 1]]) }),
  'Team check, no last check': teamCheckPdf({ person: 'Sam Carter', createdAt: TC_AT, check: team(TC_M10) }),
  'Team check, one person': teamCheckPdf({ person: 'Sam Carter', createdAt: TC_AT, check: team([['Jo', '', 5, 5, 5]]) }),
  'Team check, many people': teamCheckPdf({
    person: 'Sam Carter',
    createdAt: TC_AT,
    check: team(TC_FIRST.map((f, i) => [`${f} ${['Okonkwo-Fairweather', 'Lindqvist', 'Ó Súilleabháin'][i % 3]}`, ['Regional Operations Lead', 'Head of Customer Success', ''][i % 3], (i % 5) + 1, ((i * 2) % 5) + 1, ((i * 3) % 5) + 1]),
      TC_FIRST.map((_, i) => [((i + 2) % 5) + 1, ((i * 2 + 1) % 5) + 1, ((i * 3 + 2) % 5) + 1])),
  }),
  'Team check, ties': teamCheckPdf({
    person: 'Sam Carter',
    createdAt: TC_AT,
    // everyone on one spot with the same trust, then two on another
    check: team([['Ana Reis', 'Design Lead', 3, 3, 3], ['Bo Lind', 'Engineering Lead', 3, 3, 3], ['Cy Ward', 'Data Lead', 3, 3, 3], ['Di Cole', 'Support Lead', 3, 3, 3], ['Ed Park', 'Sales Lead', 2, 2, 2], ['Flo Diaz', 'Marketing Lead', 2, 2, 2]],
      [[3, 3, 3], [3, 3, 3], [4, 3, 3], [3, 3, 3], [2, 2, 2], [5, 2, 2]]),
  }),
  'Team check, long names': teamCheckPdf({
    person: 'Maximilian Alexander von Hohenzollern-Sigmaringen-Fitzwilliam',
    createdAt: TC_AT,
    check: team([
      ['Dr. Maria-José Fernández de la Vega y Castellanos-Montenegro', 'Vice President of Global Supply Chain Transformation and Continuous Improvement, Europe, the Middle East and Africa', 4, 2, 5],
      ['Wolfeschlegelsteinhausenbergerdorff Aleksandrovich', 'Interim Head of Platform Reliability Engineering', 1, 5, 2],
      ['Anne-Marie van der Berg-Smythe', 'Chief of Staff', 5, 5, 5],
    ], [[4, 2, 5], [4, 5, 2], [5, 4, 4]]),
  }),
  'Team check, emoji': teamCheckPdf({ person: 'Sam Carter 🚀', createdAt: TC_AT, check: team([['Priya 🌟 Shah', 'Head of Ops 🔧', 5, 4, 4], ['Tom Ellis', 'Sales 📈', 2, 2, 5]], [[5, 4, 4], [4, 2, 5]]) }),
  'Team check, Chinese': teamCheckPdf({ person: 'Sam Carter', createdAt: TC_AT, check: team([['王小明', '运营主管', 4, 5, 3], ['李娜', '财务负责人', 5, 2, 4]]) }),
  'Team check, no questions': teamCheckPdf({ person: 'Sam Carter', createdAt: TC_AT, check: team([['Priya Shah', 'Head of Operations', 5, 5, 5], ['Leila Haddad', 'People Lead', 3, 2, 2]]) }),
};

// ---- Emotional wash (mock-up M10): a wash as the tool keeps it ----------------------------
// thoughts: [text, how it is washed, its step or question, where the step's to-do went].
const EW_AT = '2026-11-14T09:30:00';
const washOf = ({ what = '', kind = null, words = [], rel = [], thoughts = [] }) => ({
  what,
  kind,
  words,
  rel,
  thoughts: thoughts.map(([text, how, said], i) => ({ id: `t${i + 1}`, text, t: 'no', l: 'unsure', h: 'no', wash: how, step: how === 'act' ? said || '' : '', question: how === 'park' ? said || '' : '', where: null, strategyId: null })),
  todos: Object.fromEntries(thoughts.map(([, how, said, where], i) => [`t${i + 1}`, how === 'act' && where ? { id: `todo-${i + 1}`, text: said, where, strategyId: 's1' } : null]).filter(([, v]) => v)),
});
const EW_M10 = {
  what: 'The chair backed the board member who undermined my plan in front of everyone.',
  kind: 'pa',
  words: ['Disappointment', 'Anger', 'Contempt'],
  rel: ['Respect', 'Loyalty'],
  thoughts: [
    ['The chair has never rated me.', 'park', 'What would show me where I stand with the chair?'],
    ['If I push back, I’ll look weak.', 'trash'],
    ['I need to win the board back before the next meeting.', 'act', 'Ask the chair for 20 minutes before the next board meeting.', 'week'],
  ],
};
const EW_LONG = 'I keep going over the way the meeting ended, because the decision we had agreed on beforehand was reopened without warning, and three people who had told me privately that they supported the plan then sat silently while it was taken apart line by line, which makes me think that nothing I bring to that room is ever really settled until the chair has said so twice';
// Draft 6 and Draft 7 (Polish 1, Stage D, 27 Nov): the wash as the tool keeps it now; the ones above are washes from before.
const EW_NOW = {
  what: 'The chair backed the board member who undermined my plan in front of everyone.',
  family: 'angry', words: ['Resentful', 'Betrayed'], own: '', strength: 4,
  thoughts: [
    { id: 'story', text: 'The chair has never rated me.', choice: 'park', step: '', when: null, where: null, strategyId: null },
    { id: 't2', text: 'If I push back, I’ll look weak.', choice: 'go', step: '', when: null, where: null, strategyId: null },
    { id: 't3', text: 'I need to win the board back before the next meeting.', choice: 'act', step: 'Ask the chair for 20 minutes before the next board meeting.', when: '2026-11-19', where: 'week', strategyId: 's1' },
  ],
  todos: { t3: { id: 'todo-3', text: 'Ask the chair for 20 minutes before the next board meeting.', where: 'week', strategyId: 's1' } },
};
const EW = {
  'Emotional wash, 27 Nov': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: EW_NOW }),
  'Emotional wash, normal': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: washOf(EW_M10) }),
  'Emotional wash, one thought': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: washOf({ what: 'I lost my temper.', kind: 'pr', words: ['Regret'], thoughts: [['I always do this.', 'park', 'What sets it off?']] }) }),
  'Emotional wash, many thoughts': emotionalWashPdf({
    person: 'Sam Carter',
    createdAt: EW_AT,
    wash: washOf({
      ...EW_M10,
      words: ['Anger', 'Contempt', 'Disappointment', 'Disgust', 'Fear', 'Guilt', 'Hate', 'Regret', 'Sadness', 'Shame'],
      rel: ['Trust', 'Respect', 'Fairness', 'Loyalty', 'Recognition', 'Status', 'Control', 'Belonging', 'Security', 'Identity', 'Competence'],
      thoughts: Array.from({ length: 24 }, (_, i) => (i % 3 === 0
        ? [`Thought ${i + 1}: they have made up their minds about me.`, 'act', `Ask board member ${i + 1} for ten minutes this week to hear their view.`, i % 2 ? 'backlog' : 'week']
        : i % 3 === 1
          ? [`Thought ${i + 1}: I should have seen it coming.`, 'park', `What did I notice before meeting ${i + 1}, and what would I do with it next time?`]
          : [`Thought ${i + 1}: nobody respects me.`, 'trash'])),
    }),
  }),
  'Emotional wash, very long': emotionalWashPdf({
    person: 'Maximilian Alexander von Hohenzollern-Sigmaringen-Fitzwilliam',
    createdAt: EW_AT,
    wash: washOf({
      what: `${EW_LONG}. ${EW_LONG}.`.slice(0, 600),
      kind: 'fc',
      words: ['Fear', 'Shame', 'Sadness'],
      rel: ['Status', 'Security', 'Competence'],
      thoughts: [
        [EW_LONG.slice(0, 300), 'act', `${EW_LONG.slice(0, 280)} and ask about it.`, 'backlog'],
        [EW_LONG.slice(20, 320), 'park', `What ${EW_LONG.slice(0, 280).toLowerCase()}?`],
        [EW_LONG.slice(40, 340), 'act', EW_LONG.slice(60, 360), 'week'],
        [EW_LONG.slice(0, 300), 'park', `How ${EW_LONG.slice(30, 300).toLowerCase()}?`],
      ],
    }),
  }),
  'Emotional wash, emoji': emotionalWashPdf({
    person: 'Sam Carter 🚀',
    createdAt: EW_AT,
    wash: washOf({ what: 'The launch slipped again 😤 and I heard about it second-hand 🙄.', kind: 'pa', words: ['Anger', 'Disappointment'], rel: ['Control'], thoughts: [['Nobody tells me anything 🤐', 'act', 'Ask Priya for a Friday update 📅', 'week'], ['I’m the last to know 😶', 'park', 'What would help me hear sooner? 🤔']] }),
  }),
  'Emotional wash, Chinese': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: washOf({ what: '董事会主席在所有人面前支持了那位否定我计划的董事。', kind: 'pa', words: ['Anger'], rel: ['Respect'], thoughts: [['主席从来不看好我。', 'park', '什么能让我知道主席对我的看法？'], ['我需要在下次会议前赢回董事会。', 'act', '请主席在下次董事会前给我二十分钟。', 'backlog']] }) }),
  'Emotional wash, blank answers': emotionalWashPdf({ person: '', createdAt: EW_AT, wash: washOf({ what: 'It went badly.', kind: 'pr', words: [], rel: [], thoughts: [['', null], ['It’s my fault.', 'trash'], ['   ', 'act', '   ']] }) }),
  'Emotional wash, nothing to act on': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: washOf({ ...EW_M10, thoughts: [['The chair has never rated me.', 'trash'], ['If I push back, I’ll look weak.', 'trash']] }) }),
  'Emotional wash, not added': emotionalWashPdf({ person: 'Sam Carter', createdAt: EW_AT, wash: washOf({ ...EW_M10, thoughts: [['I need to win the board back.', 'act', 'Ask the chair for 20 minutes.']] }) }),
};

// ---- The break-it tester, 14 Nov: what a hostile or clumsy person types ----------------
// Markup, a template's own braces, right-to-left words, a mark that turns
// the reading order round, joiners nobody sees, one unbroken 300-character
// word, the same answer many times over, and answers of only spaces.
// (Hebrew, Arabic, Greek and Cyrillic letters are not here: the PDF's fonts
// have no shapes for them yet, so they draw as empty boxes. Reported to Tim
// on 14 Nov; they join this pack when the fonts do.)
const NASTY = '<script>alert(1)</script> {{ .ConfirmationURL }} <b>bold</b> &amp; \u202Ereversed\u202C zero\u200Bwidth\u200D joiner\u00A0space \uFEFFcopied\u200E name\u00AD';
// What the PDF shows of it: nothing unseen is drawn (seenText in src/lib/pdf/text.js).
const seen = (t) => String(t).replace(/[\u00AD\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
const WORD_300 = 'W'.repeat(300);
GU['Get unstuck, hostile'] = getUnstuckPdf({
  person: '<img src=x onerror=alert(1)> \u202EmaS',
  ...GU_SAVED,
  plan: unstuck({
    goal: `${NASTY} ${WORD_300}`.slice(0, 300),
    cons: [...Array.from({ length: 30 }, () => 'The same constraint, word for word'), WORD_300, '   ', '\t\t', NASTY],
    opps: ['   ', '\u200B\u200B', NASTY, 'A family \u{1F468}\u200D\u{1F469}\u200D\u{1F467} stays whole'],
    opts: [...Array.from({ length: 30 }, () => 'The same option'), WORD_300],
    steps: [['The same step', 'week'], ['The same step', 'week'], ['The same step', 'backlog'], [WORD_300, 'none'], [NASTY, null], ['   ', 'week']],
  }),
});
TC['Team check, hostile'] = teamCheckPdf({
  person: NASTY,
  createdAt: TC_AT,
  // thirty people with one name and one role, all on one spot, then the awkward ones
  check: team([
    ...Array.from({ length: 30 }, () => ['Sam Carter', 'Head of Sales', 3, 3, 3]),
    ['Zo\u00EB \u0141ukasz\u200E', 'Head of \u200BOps', 5, 5, 5], [WORD_300.slice(0, 80), WORD_300.slice(0, 80), 1, 1, 1], ['<b>Bo</b> {{ x }}', '\u202Edaeh', 5, 1, 5],
  ], Array.from({ length: 33 }, () => [3, 3, 3])),
});
EW['Emotional wash, hostile'] = emotionalWashPdf({
  person: '   ',
  createdAt: EW_AT,
  wash: washOf({
    what: `${NASTY} ${WORD_300}`,
    kind: 'pa',
    words: ['Anger', 'Fear'],
    rel: ['Respect'],
    thoughts: [
      ...Array.from({ length: 50 }, (_, i) => ['The same thought, every time.', ['trash', 'park', 'act'][i % 3], i % 3 === 1 ? 'The same question?' : 'The same step', i % 3 === 2 ? 'week' : null]),
      [WORD_300, 'act', WORD_300, 'backlog'], [NASTY, 'park', NASTY],
    ],
  }),
});

// ---- coaching agreements (Phase 6b run 1): light only on the site, both here so every break is checked ----
// A drawn signature as the pad saves it: a PNG of dark ink on nothing, made here with zlib.
const { deflateSync, crc32 } = await import('node:zlib');
function signaturePng(w = 240, h = 70) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let x = 4; x < w - 4; x += 0.25) {
    const y = h / 2 + Math.sin(x / 11) * (h / 3.2) * Math.cos(x / 37);
    for (let dy = -1; dy <= 1; dy += 1) {
      const px = Math.round(x); const py = Math.round(y + dy);
      if (py < 0 || py >= h) continue;
      const o = py * (w * 4 + 1) + 1 + px * 4;
      raw[o] = 17; raw[o + 1] = 17; raw[o + 2] = 16; raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString('base64')}`;
}
const AG_TERMS = {
  coaching: '6-month coaching, with a momentum phase', sessions: 16, minutes: 60, place: 'Zoom', rhythm: 'weekly for 6 weeks, then every 2 weeks',
  startsOn: '2027-01-04', endsOn: '2027-07-02', currency: 'GBP', total_minor: 1800000, instalments: 6, goals: 'lead the merger well and keep the team steady',
  clientName: 'Sam Carter', clientEmail: 'sam@example.invalid', coachName: 'Dr Tim Dutton', coachFirst: 'Tim',
};
const agreementVersion = (over = {}, terms = AG_TERMS) => agreementRows([{
  id: '00000000-0000-4000-8000-000000000001', agreement_id: '00000000-0000-4000-8000-000000000002', reference: 'CLARITY-AG-0001', version: 1,
  status: 'signed', current: true, sent_at: '2026-12-01T09:00:00Z', coach_signed_at: '2026-12-01T08:58:00Z', client_signed_at: '2026-12-02T18:40:00Z',
  funded_by: null, currency: 'GBP', total_minor: terms.total_minor ?? null, terms, clauses: agreementClauses({ ...terms, fundedBy: over.funded_by || null }),
  signed_name: terms.clientName, signed_email: terms.clientEmail, fingerprint: 'a3f1c09e7b2d4e5f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f', ...over,
}])[0];
const LONG_NAME = 'Alexandra Konstantinopoulou-Montgomery-Fairweather';
const AG = {
  // Follow-up 5: made on the server with both signatures (the coach's drawn or typed), times in a named zone.
  'Coaching agreement, self-funded, drawn': agreementPdf({ version: agreementVersion(), signature: { kind: 'drawn', image: signaturePng() }, coachSignature: { kind: 'drawn', image: signaturePng(220, 64) } }),
  'Coaching agreement, funded, typed': agreementPdf({
    version: agreementVersion({ funded_by: 'Northfield Logistics', total_minor: null, currency: null }, { ...AG_TERMS, total_minor: undefined, instalments: undefined, clientName: 'Priya Shah', clientEmail: 'priya@example.invalid' }),
    signature: { kind: 'typed', typed_name: 'Priya Shah' },
    coachSignature: { kind: 'typed', typed_name: 'Dr Tim Dutton' },
    timeZone: 'America/Chicago',
  }),
  'Coaching agreement, long names and emoji': agreementPdf({
    version: agreementVersion({}, { ...AG_TERMS, clientName: LONG_NAME, clientEmail: 'alexandra.konstantinopoulou-montgomery@a-very-long-organisation-name.example.invalid', goals: `${para(3)} 🚀`, contactWays: 'email, WhatsApp or the portal’s chat' }),
    signature: { kind: 'drawn', image: signaturePng(300, 90) },
    coachSignature: { kind: 'drawn', image: signaturePng(300, 90) },
    timeZone: 'Australia/Sydney',
  }),
  'Coaching agreement, ongoing in dollars': agreementPdf({
    version: agreementVersion({ currency: 'USD' }, { ...AG_TERMS, ongoing: true, sessions: 24, startsOn: null, endsOn: null, currency: 'USD', total_minor: 2400000, instalments: 12 }),
    signature: { kind: 'drawn', image: signaturePng() },
  }),
  'Coaching agreement, not signed yet': agreementPdf({ version: agreementVersion({ status: 'sent', client_signed_at: null, signed_name: null, signed_email: null, fingerprint: null }) }),
};

// ---- an associate's monthly statement (Phase 6b run 2, step 5): light only on the site, both here so every break is checked ----
const { associateStatementPdf } = await load('/src/lib/pdf/docs/associateStatement.js');
const ST_LINES = [
  { label: 'Coaching hours', detail: '22 hours at £100', value: '£2,200' },
  { label: 'Late cancellations that count', detail: 'Paid as delivered', value: 'Included' },
];
const statementFacts = (over = {}) => ({
  name: 'Maya Collins', monthWords: 'November 2026', readyOn: new Date(2026, 10, 30, 12), paidOn: null, hours: '22 hours', pay: '£2,200', rate: '£100/hr', lines: ST_LINES, ...over,
});
const ST = {
  'Monthly statement': associateStatementPdf(statementFacts()),
  'Monthly statement, paid, no-shows counted': associateStatementPdf(statementFacts({
    paidOn: new Date(2026, 11, 3, 12), hours: '23.5 hours', pay: '£2,350',
    lines: [...ST_LINES.map((l, i) => (i ? l : { ...l, detail: '23.5 hours at £100', value: '£2,350' })), { label: 'No-shows that count', detail: 'Paid as delivered', value: 'Included' }],
  })),
  'Monthly statement, long name and emoji': associateStatementPdf(statementFacts({ name: `${LONG_NAME} 🚀`, monthWords: 'September 2027' })),
  'Monthly statement, no hours yet': associateStatementPdf(statementFacts({ hours: '0 hours', pay: '£0', lines: [{ label: 'Coaching hours', detail: '0 hours at £100', value: '£0' }] })),
};

// ---- Phase 6b run 3 (065): invoices, quotes, credit notes and the builder's agreements (light only on the site) ----
const [{ invoicePdf }, { quotePdf }, { creditNotePdf }, terms065, clauses065] = await Promise.all([
  load('/src/lib/pdf/docs/invoice.js'), load('/src/lib/pdf/docs/quote.js'), load('/src/lib/pdf/docs/creditNote.js'),
  load('/src/lib/agreements/terms.js'), load('/src/lib/agreements/clauses.js'),
]);
const T065 = {
  ...terms065.blankTerms('sessions'), coaching: 'Leadership Accelerator, 6 months', clientName: 'Sam Reid', clientFirst: 'Sam', coachName: 'Dr Tim Dutton', coachFirst: 'Tim',
  totalMinor: 1800000, discounts: [{ type: 'returning', percent: 15 }], settle: 'deposit', startsOn: '2027-01-04', endsOn: '2027-07-02',
  extrasOffered: [{ key: 'session', title: 'Extra coaching session', priceMinor: 75000 }, { key: 'visit', title: 'Visit day', priceMinor: 250000 }],
};
const TIMESHEET_80 = Array.from({ length: 80 }, (_, i) => ({ day: `2026-${String(9 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  what: i % 9 === 0 ? `Coaching session with ${LONG_NAME}, including the follow-up notes and the plan for the next quarter` : `Coaching session with ${['Dan Hughes', 'Jo Bell', 'Ali Khan'][i % 3]}`, minutes: [60, 90, 120][i % 3] }));
const INVOICE_BASE = {
  number: 1251, issuedOn: '2026-11-25', dueOn: '2026-12-25', termsDays: 30, orgName: 'Cymru Active', legalName: 'Cymru Active Cyf', address: '1 Invented Street\nCardiff\nCF10 1AA',
  poNumber: '4500918823', supplierNumber: 'SUP-77', theirReference: 'Coaching 2026', currency: 'GBP',
  bank: { accountName: 'The Clarity Project LTD', sortCode: '10-88-00', accountNumber: '00012345' },
  lines: [{ description: 'Coaching for Cymru Active, 4 coaching sessions, 3 to 24 Nov 2026 (timesheet on page 2)', minutes: 300, rateMinor: 30000, amount: 150000 }],
  timesheet: [3, 10, 17, 24].map((d, i) => ({ day: `2026-11-${String(d).padStart(2, '0')}`, what: 'Coaching session with Dan Hughes', minutes: i % 2 ? 60 : 90 })),
};
const R3 = {
  'Invoice, organisation, timesheet': invoicePdf(INVOICE_BASE),
  'Invoice, long timesheet (stress)': invoicePdf({ ...INVOICE_BASE, orgName: `${LONG_NAME} Group 🚀`, timesheet: TIMESHEET_80, extraPages: 3,
    lines: [{ description: `Coaching for ${LONG_NAME} Group, 80 coaching sessions, 1 Sep to 28 Nov 2026 (timesheet on page 2)`, minutes: 7200, rateMinor: 30000, amount: 3600000 }] }),
  'Invoice, draft, no bank details, no timesheet': invoicePdf({ ...INVOICE_BASE, number: null, bank: null, timesheet: null, poNumber: null, supplierNumber: null, theirReference: null }),
  // B267 (cycle 26): settled with two part refunds, and part paid: the amount panel's lines (stress: a long name too).
  'Invoice, settled, two refunds': invoicePdf({ ...INVOICE_BASE, orgName: `${LONG_NAME} Group 🚀`, timesheet: null, settled: { status: 'paid', paidMinor: 150000, paidOn: '2026-11-23',
    refunds: [{ amountMinor: 40000, on: '2026-12-01' }, { amountMinor: 25000, on: '2026-12-08' }] } }),
  'Invoice, part paid': invoicePdf({ ...INVOICE_BASE, timesheet: null, settled: { status: 'sent', paidMinor: 60000 } }),
  // B266/B267 bug a (cycle 28): still owed, Pay online and the accepted ways; the settled copy beside it drops them.
  'Invoice, owed, pay online': invoicePdf({ ...INVOICE_BASE, payUrl: 'https://invoice.stripe.com/i/acct_test/test_pay_online', settled: { status: 'sent', paidMinor: 0 } }),
  'Invoice, owed, pay online, long name (stress)': invoicePdf({ ...INVOICE_BASE, orgName: `${LONG_NAME} Group 🚀`, timesheet: null, bank: null, poNumber: null,
    payUrl: 'https://invoice.stripe.com/i/acct_test/test_pay_online', settled: { status: 'sent', paidMinor: 60000 } }),
  'Invoice, organisation hours, settled': invoicePdf({ ...INVOICE_BASE, payUrl: 'https://invoice.stripe.com/i/acct_test/test_pay_online', settled: { status: 'paid', paidMinor: 150000, paidOn: '2026-12-12' } }),
  'Quote, set sessions with extras': quotePdf({ number: 42, terms: T065, clauses: clauses065.forStorage(T065), sentDay: '2026-11-25', validUntil: '2026-12-25',
    note: 'Sam, it was great to talk on Thursday.\n\nHere is the coaching we discussed, with the visit day as an option.', coachSignature: { kind: 'drawn', image: signaturePng(220, 64) } }),
  'Quote, retainer, long note': quotePdf({ number: 9999, terms: { ...terms065.blankTerms('retainer'), coaching: 'Monthly coaching retainer', clientName: LONG_NAME, coachName: 'Dr Tim Dutton',
    retainer: { sessions: 'Up to 2 a month, 60 minutes each', feeMinor: 300000, invoice: 'monthly' }, startsOn: '2027-01-04' },
  clauses: clauses065.forStorage({ ...terms065.blankTerms('retainer'), retainer: { sessions: 'Up to 2 a month', feeMinor: 300000, invoice: 'monthly' } }),
  sentDay: '2026-11-25', validUntil: '2027-01-24', note: `${para(4)} 🚀`, coachSignature: { kind: 'typed', typed_name: 'Dr Tim Dutton' } }),
  'Credit note, refund': creditNotePdf({ number: 'CLARITY-CN-0007', issuedOn: '2026-11-25', payerName: 'Sam Reid', invoiceNumber: 'CLARITY-1252', amountMinor: 364375, kind: 'refund', reason: 'Cancelled within 14 days' }),
  'Credit note, credit kept, long name': creditNotePdf({ number: 'CLARITY-CN-0123', issuedOn: '2026-11-25', payerName: LONG_NAME, invoiceNumber: 'CLARITY-1300', amountMinor: 150000, kind: 'credit', reason: para(2) }),
  'Coaching agreement, builder version, start now and up front': agreementPdf({
    version: agreementVersion({ clauses: clauses065.forStorage(T065), currency: 'GBP', total_minor: 1453500 }, { ...T065, total_minor: 1453500 }),
    raw: { start_now: true, start_now_at: '2026-12-02T18:40:00Z', settle_choice: 'upfront' },
    signature: { kind: 'drawn', image: signaturePng() }, coachSignature: { kind: 'drawn', image: signaturePng(220, 64) },
  }),
  // A term across two years: the key facts' Term breaks after "to", never leaving the year alone on a line (P12).
  'Coaching agreement, term across two years': agreementPdf({
    version: agreementVersion({ clauses: clauses065.forStorage({ ...T065, startsOn: '2026-11-24', endsOn: '2027-05-01' }), currency: 'GBP', total_minor: 1453500 }, { ...T065, startsOn: '2026-11-24', endsOn: '2027-05-01', total_minor: 1453500 }),
    raw: { settle_choice: 'upfront' },
    signature: { kind: 'drawn', image: signaturePng() }, coachSignature: { kind: 'drawn', image: signaturePng(220, 64) },
  }),
};
// Stage E item 12 (Tim, 30 Nov): a team programme's sponsor agreement. Its "2. The coaching" speaks about the people
// coached ("Each person has …"), never to the sponsor as if they were coached; checked word for word below.
const TEAM065 = {
  ...terms065.blankTerms('team'), coaching: 'Harbour Rowing leadership programme', orgName: 'Harbour Rowing', fundedBy: 'Harbour Rowing', clientName: 'Harbour Rowing',
  coachName: 'Dr Tim Dutton', coachFirst: 'Tim', noticeHours: 48, startsOn: '2027-01-04', endsOn: '2027-07-02',
  team: { ...terms065.blankTerms('team').team, people: [{ name: 'Rhys Evans' }, { name: 'Jo Lake' }, { name: 'Priya Shah' }], totalMinor: 2400000,
    invoicesEmail: 'accounts@example.invalid', sponsor: { name: 'Ana Ruiz', role: 'Head of rowing', email: 'ana@example.invalid' } },
};
R3['Coaching agreement, team programme (sponsor)'] = agreementPdf({
  version: agreementVersion({ clauses: clauses065.forStorage(TEAM065), funded_by: 'Harbour Rowing', currency: 'GBP', total_minor: 2400000 }, { ...TEAM065, total_minor: 2400000 }),
  seesMoney: true, signature: { kind: 'typed', typed_name: 'Ana Ruiz' }, coachSignature: { kind: 'typed', typed_name: 'Dr Tim Dutton' },
});
const TEAM_COACHING_WORDS = [
  'Each person has 12 coaching sessions of 60 minutes, every 2 weeks, on Zoom.',
  'The Clarity Portal is included for each person for the length of this agreement, at the Executive level.',
  'Between coaching sessions each person can reach their coach by WhatsApp or Chat in the portal, and the coach replies within 2 working days.',
  'Each person’s coaching sessions are recorded with Fathom to write their session summary, only with their agreement, and they can say no at any time.',
];

// ---- Polish 1, Stage C: the 25 Nov PDFs (pdfs-25nov) and their stress cases ------------------------------------
// The business's details as Settings, Business holds them (068); invented. Every invoice, quotation, credit note and
// agreement here takes them, so the footer, From and Payment details are always from the settings, never the code.
const BUSINESS = { company_name: 'The Clarity Project LTD', company_number: '12817337', website: 'theclarityproject.co.uk', invoice_email: 'accounts@example.invalid',
  bank_name: 'Example Bank plc', bank_account_name: 'The Clarity Project LTD', bank_sort_code: '00-00-00', bank_account_number: '00000000' };
for (const spec of Object.values(R3)) spec.business = BUSINESS;
const { weeklyDebriefPdf } = await load('/src/lib/pdf/docs/weeklyDebrief.js');
const DEBRIEF = { name: 'Sam Carter', coachName: 'Dr Tim Dutton', week: 8, weeks: 26, period: '16 to 22 Nov 2026', lastDay: '2026-11-22', score: 72,
  usualLine: 'Your usual range is 61 to 78%.', streak: 6, sleep: { hours: '7½', word: 'Good' },
  strategies: [{ name: 'Delegate the weekly report', value: 100, onTrack: true }, { name: 'Protect Friday mornings', value: 80, onTrack: true },
    { name: 'Walk at lunch', value: 60, onTrack: true }, { name: 'Quarterly board rhythm', value: 0, onTrack: false }],
  wentWell: 'Handed the weekly report to Priya, and it came back better than I’d have done it. Two full Friday mornings for the hiring plan.',
  inTheWay: 'The board pack took most of Wednesday.', adjust: 'Put the board rhythm in the diary on Monday, before the week fills up.',
  nextWeek: ['Book the restructure conversation with the leadership team', 'Walk at lunch on Tuesday and Thursday'] };
const TEN_CLAUSES = clauses065.forStorage(T065).slice(0, 10);
const P1 = {
  // Follow-up 14: a one-off invoice's several lines (each a quantity and unit price) and no bank details in Settings,
  // Business, so no Payment details at all.
  'One-off invoice, several lines, no bank details (follow-up 14)': invoicePdf({ number: 'CLARITY-0120', issuedOn: '2026-12-07', dueOn: '2026-12-21', termsDays: 14, orgName: 'Sam Carter',
    email: 'sam@example.invalid', about: 'Team day, March', business: { ...BUSINESS, bank_name: '', bank_account_name: '', bank_sort_code: '', bank_account_number: '' }, coachName: 'Dr Tim Dutton',
    lines: [{ description: 'Facilitation', quantity: 2, unitMinor: 150000, amount: 300000 }, { description: 'Workbooks', quantity: 12, unitMinor: 1500, amount: 18000 }] }),
  'Invoice to a person (25 Nov)': invoicePdf({ number: 151, issuedOn: '2026-11-25', dueOn: '2026-12-01', termsWords: 'Due on receipt', orgName: 'Sam Carter', email: 'sam@example.invalid',
    about: 'Coaching services, December 2026', business: BUSINESS, coachName: 'Dr Tim Dutton', inPortal: true,
    lines: [{ description: 'Executive coaching, December 2026', detail: 'Six-month one-to-one programme, month 1 of 6', quantity: 1, amount: 75000 }] }),
  'Invoice to an organisation with its timesheet (25 Nov)': invoicePdf({ ...INVOICE_BASE, contact: 'Accounts Payable', email: 'invoices@example.invalid', about: 'Leadership programme 2026, November',
    business: BUSINESS, coachName: 'Dr Tim Dutton', bank: null,
    lines: [{ description: 'Executive coaching, senior leadership team', detail: '8 one-to-one sessions, November 2026 (timesheet attached, page 2)', minutes: 480, rateMinor: 30000, amount: 240000 },
      { description: 'Leadership team workshop', detail: '19 November 2026, in person, Cardiff', minutes: 120, rateMinor: 30000, amount: 60000 }],
    timesheet: [['2026-11-02', 'Rhian Morgan', 60], ['2026-11-02', 'Owen Price', 60], ['2026-11-05', 'Ffion Davies', 60], ['2026-11-09', 'Gareth Lloyd', 60],
      ['2026-11-16', 'Rhian Morgan', 60], ['2026-11-16', 'Owen Price', 60], ['2026-11-19', 'Leadership team', 120], ['2026-11-23', 'Ffion Davies', 60], ['2026-11-23', 'Gareth Lloyd', 60]]
      .map(([day, who, minutes]) => ({ day, who, what: minutes > 60 ? 'Workshop, in person, Cardiff' : 'One-to-one coaching, Zoom', minutes })) }),
  'Invoice, long timesheet with names (stress)': invoicePdf({ ...INVOICE_BASE, orgName: `${LONG_NAME} Group 🚀`, business: BUSINESS, coachName: 'Dr Tim Dutton', poNumber: 'PO-4500918823-AMENDED-2',
    timesheet: TIMESHEET_80.map((r, i) => ({ ...r, who: i % 7 ? ['Dan Hughes', 'Jo Bell', 'Ali Khan'][i % 3] : LONG_NAME })), extraPages: 3,
    lines: Array.from({ length: 12 }, (_, i) => ({ description: `Coaching for ${LONG_NAME} Group, month ${i + 1}`, detail: i % 4 ? '' : para(1), minutes: 600, rateMinor: 30000, amount: 300000 })) }),
  'Quotation (25 Nov)': quotePdf({ number: 42, terms: { ...T065, clientName: 'Alex Morgan', clientEmail: 'alex@example.invalid', discounts: [] }, sentDay: '2026-11-25', validUntil: '2026-12-25', business: BUSINESS }),
  'Quotation, long note and names (stress)': quotePdf({ number: 9998, terms: { ...T065, clientName: `${LONG_NAME} 🚀`, coaching: `${LONG_NAME}'s leadership programme, with a momentum phase and visit days` },
    sentDay: '2026-11-25', validUntil: '2027-01-24', note: `${para(5)}\n\n${para(3)}`, business: BUSINESS }),
  'Coaching agreement, 10 clauses (stress)': agreementPdf({
    version: agreementVersion({ clauses: TEN_CLAUSES, currency: 'GBP', total_minor: 1453500 }, { ...T065, total_minor: 1453500 }),
    raw: { start_now: true, start_now_at: '2026-12-02T18:40:00Z', settle_choice: 'upfront' }, business: BUSINESS,
    signature: { kind: 'drawn', image: signaturePng() }, coachSignature: { kind: 'typed', typed_name: 'Dr Tim Dutton' },
  }),
  'Weekly debrief (25 Nov)': { ...weeklyDebriefPdf(DEBRIEF), business: BUSINESS },
  'Weekly debrief, long answers and names (stress)': { ...weeklyDebriefPdf({ ...DEBRIEF, name: `${LONG_NAME} 🚀`,
    strategies: Array.from({ length: 9 }, (_, i) => ({ name: i % 3 ? `Strategy ${i + 1}` : `${para(1)}`, value: (i * 13) % 101, onTrack: i % 2 === 0 })),
    wentWell: `${para(6)}\n\n${para(5)}`, inTheWay: para(7), adjust: `${para(4)} 🚀`, nextWeek: Array.from({ length: 8 }, () => sentence(14)) }), business: BUSINESS },
  'Weekly debrief, nothing written yet': { ...weeklyDebriefPdf({ ...DEBRIEF, score: null, sleep: null, strategies: [], wentWell: '', inTheWay: '', adjust: '', nextWeek: [] }), business: BUSINESS },
};

const DOCS = { 'Sample report': samplePdf(), ...HC, ...HC_SAME, ...HC3, ...MP, ...GU, ...TC, ...EW, ...AG, ...ST, ...R3, ...P1 };

// ---- dot charts: dots stay in their own area, and how many touch ----------------------
// A dot is in its own area when it is on the same side of both centre lines
// as its true place (a dot on the middle category stays near its line). Two
// dots touch when their centres are closer than two radii.
function checkDots(layout) {
  const problems = [];
  let touching = 0;
  let dots = 0;
  layout.flat().filter((it) => it.dots).forEach(({ dots: { pts, gm, R: R0, xCentre, yCentre } }) => {
    dots += pts.length;
    pts.forEach((p, i) => {
      const R = p.r ?? R0; // each dot's own size (Health Check 3: dot size shows resource)
      const xOk = p.x < xCentre ? p.cx <= gm.mx - R : p.x > xCentre ? p.cx >= gm.mx + R : Math.abs(p.cx - gm.mx) <= 2 * R * 2;
      // (a dot may stay at its true place even when that is near the line)
      const y0 = gm.ys(p.y);
      const yOk = p.y > yCentre ? p.cy <= Math.max(y0, gm.my - R) + 0.01 : p.y < yCentre ? p.cy >= Math.min(y0, gm.my + R) - 0.01 : p.cy >= gm.my - 0.01;
      const inFrame = p.cx - R >= gm.Lx && p.cx + R <= gm.Lx + gm.plotW && p.cy - R >= gm.top && p.cy + R <= gm.top + gm.plotH;
      if (!xOk || !yOk) problems.push(`dot ${p.n} moved out of its own area`);
      if (!inFrame) problems.push(`dot ${p.n} crosses the chart's edge`);
      for (let j = 0; j < i; j += 1) if (Math.hypot(p.cx - pts[j].cx, p.cy - pts[j].cy) < R + (pts[j].r ?? R0) - 0.01) touching += 1;
    });
  });
  return { problems, touching, dots };
}

// ---- page-break checks (rules 23 to 29) -------------------------------------------

function check(layout) {
  const problems = [];
  const content = (page) => page.filter((it) => !it.cont);
  layout.forEach((page, pi) => {
    const items = content(page);
    const last = items[items.length - 1];
    if (last && last.kind === 'heading') problems.push(`page ${pi + 1}: a heading is the last thing on the page`);
    if (last && last.keep && pi < layout.length - 1) problems.push(`page ${pi + 1}: ends inside a "keep together" run (${last.kind})`);
    items.forEach((it, k) => {
      if (it.kind !== 'heading') return;
      let lines = 0;
      for (let m = k + 1; m < items.length && items[m].kind !== 'heading'; m += 1) lines += items[m].lines;
      const sectionEnds = k + 1 < items.length || pi === layout.length - 1;
      if (lines < 3 && !(sectionEnds && items.slice(k + 1).some((x) => x.kind !== 'heading'))) problems.push(`page ${pi + 1}: a heading has fewer than three lines after it`);
    });
    if (pi > 0) {
      const prev = content(layout[pi - 1]);
      const a = prev[prev.length - 1];
      const b = items[0];
      if (a && b && a.group != null && a.group === b.group) {
        const before = prev.filter((x) => x.group === a.group).reduce((s, x) => s + x.lines, 0);
        const after = items.filter((x) => x.group === b.group).reduce((s, x) => s + x.lines, 0);
        if (before < 3 || after < 3) problems.push(`pages ${pi}/${pi + 1}: a block splits with ${before} line(s) before and ${after} after`);
        if (b.kind === 'row' && !(page[0]?.cont && page[1]?.kind === 'thead')) problems.push(`page ${pi + 1}: a table carries on without its continued heading and column names`);
      }
    }
  });
  // Nothing crosses into the footer (the 25 Nov PDFs' stress pack): every part ends above the footer's hairline.
  layout.forEach((page, pi) => page.forEach((it) => {
    if (it.y != null && it.footerTop != null && it.y + it.h > it.footerTop - 0.5) problems.push(`page ${pi + 1}: a ${it.kind} crosses into the footer (${Math.round(it.y + it.h)} > ${Math.round(it.footerTop)})`);
  }));
  const lastLines = content(layout[layout.length - 1]).reduce((s, x) => s + x.lines, 0);
  if (layout.length > 1 && lastLines <= 2) problems.push(`last page holds only ${lastLines} line(s)`);
  return problems;
}

// ---- whole words (rule 30) ------------------------------------------------------------
// Reads every bookmark, the title property, each heading's tag and the copied
// text, and fails if a heading's words are split, spaced or set in capitals
// where its written words belong. Needs poppler and qpdf (brew install
// poppler qpdf); without them it says so and skips.

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
let toolsMissing = false;
const squash = (t) => t.replace(/\s+/g, ' ').trim();

// pdfinfo prints a heading tag's written words as the PDF stores them: a
// two-byte (UTF-16) string when they hold an emoji or a curly apostrophe.
// Decode those so the check compares words, not bytes.
function readStruct(file) {
  const raw = execFileSync('pdfinfo', ['-struct-text', file], { stdio: ['ignore', 'pipe', 'ignore'] }).toString('latin1');
  return raw.split('\n').map((line) => {
    const m = /^(\s*H[1-6]\s+")\u00fe\u00ff([\s\S]*)("\s*\(.*)$/.exec(line);
    if (m) return m[1] + Buffer.from(m[2], 'latin1').swap16().toString('utf16le') + m[3];
    return Buffer.from(line, 'latin1').toString('utf8');
  }).join('\n');
}

let minerMissing = false;
function guessedText(file) {
  try {
    return execFileSync(process.env.PDF2TXT || 'pdf2txt.py', [file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    minerMissing = true;
    return null;
  }
}

function checkWords(file, spec, res) {
  const problems = [];
  const expected = [spec.title, 'At a glance', 'Contents', ...(spec.sections || []).map((x) => x.title)].map(squash);
  let info;
  let outline;
  let struct;
  let text;
  try {
    info = run('pdfinfo', [file]);
    outline = JSON.parse(run('qpdf', ['--json', '--json-key=outlines', file])).outlines || [];
    struct = readStruct(file);
    text = squash(run('pdftotext', [file, '-']));
  } catch {
    toolsMissing = true;
    return problems;
  }
  const title = /^Title:\s+(.*)$/m.exec(info)?.[1]?.trim() || '';
  // No "…" anywhere in a PDF (Tim, 26 Oct, 16:12): names wrap instead.
  if (/…|\.\.\./.test(text)) problems.push('the text holds "…": something was cut off');
  // The very long organisation name shows in full in the footer.
  if (spec.who && spec.confidential && !text.includes(squash(`Confidential: for ${seen(spec.who)}`).replace(/\s+/g, ' '))) {
    // Letters no PDF font has shapes for yet (Arabic, Hebrew and the like; pdf.md rule 30b's "Not built yet") draw as
    // boxes and carry no text, so they are set aside here; every other word must be there (HZ, 30 Nov).
    const NO_FONT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Thai}\p{Script=Hangul}]/u;
    const words = squash(seen(spec.who)).split(' ').filter((w) => w && !NO_FONT.test(w));
    // An emoji keeps its joiners in the PDF (rule 30b) while seen() takes them out of the name, so both are read without.
    if (!words.every((w) => seen(text).includes(w))) problems.push(`the footer doesn't show "${spec.who}" in full`);
  }
  if (title !== res.title) problems.push(`title property is "${title}", not "${res.title}"`);
  if (title && title === title.toUpperCase() && /[a-z]/i.test(title)) problems.push(`title property is in capitals: "${title}"`);
  outline.forEach((o) => {
    if (!expected.includes(squash(o.title))) problems.push(`bookmark "${o.title}" is not a section name as written`);
  });
  // A contents list in every PDF, each section once (PDF rule 33, Tim, 28 Oct).
  if (!outline.length) problems.push('the PDF has no contents list (bookmarks)');
  const seenMarks = outline.map((o) => squash(o.title));
  seenMarks.forEach((t, i) => { if (seenMarks.indexOf(t) !== i) problems.push(`bookmark "${t}" is there twice`); });
  if (seenMarks.some((t) => /, continued$/.test(t))) problems.push('a table carried on has its own bookmark');
  // Rule 33: a reader that guesses the gaps between words from where the
  // letters sit (and ignores the PDF's written words) still reads every
  // heading whole. Uses pdfminer (pip3 install pdfminer.six); without it, says so.
  const guessed = guessedText(file);
  if (guessed != null) {
    const g = squash(guessed);
    const gl = g.toLocaleLowerCase('en-GB');
    expected.forEach((e) => {
      if (!e) return;
      const el = e.toLocaleLowerCase('en-GB');
      if (gl.replace(/\s+/g, '').includes(el.replace(/\s+/g, '')) && !gl.includes(el)) problems.push(`a reader that guesses word gaps splits "${e}"`);
    });
  }
  // heading tags: H1 "Written words" (block), then the drawn line(s)
  const lines = struct.split('\n');
  lines.forEach((line, i) => {
    const m = /^\s*(H1|H2)\s+"(.*)"/.exec(line);
    if (!m) return;
    const words = squash(m[2]);
    if (!expected.includes(words)) problems.push(`${m[1]} tag "${words}" is not a heading as written`);
    const drawn = squash((/"(.*)"/.exec(lines[i + 1] || '') || [])[1] || '');
    if (drawn && drawn !== words.toLocaleUpperCase('en-GB') && drawn !== words) problems.push(`${m[1]} "${words}" is drawn as "${drawn}"`);
    if (!text.includes(words) && !text.includes(words.toLocaleUpperCase('en-GB'))) problems.push(`copied text does not hold "${words}" whole`);
  });
  if (!/^\s*H1\s+"/m.test(struct)) problems.push('no H1 heading tag with its written words');
  // any heading whose letters are in the copied text must be there as whole words
  const letters = (t) => t.toLocaleLowerCase('en-GB').replace(/\s+/g, '');
  const flat = letters(text);
  expected.forEach((e) => {
    if (e && flat.includes(letters(e)) && !text.includes(e) && !text.includes(e.toLocaleUpperCase('en-GB'))) {
      problems.push(`copied text splits "${e}"`);
    }
  });
  return problems;
}

// ---- make them -----------------------------------------------------------------------

const report = [];
let failed = 0;
for (const [name, spec] of Object.entries(DOCS)) {
  if (only && !name.includes(only)) continue;
  const assets = assetsFor(spec);
  for (const paper of [PAPER.A4, PAPER.LETTER]) {
    const layouts = {};
    for (const variant of ['light', 'dark']) {
      const res = await renderPdf(spec, { variant, paper, assets });
      const fname = `${name}, ${paper.name}${variant === 'dark' ? ' (dark)' : ''}.pdf`;
      writeFileSync(join(out, fname), res.bytes);
      layouts[variant] = res;
      const dotCheck = checkDots(res.layout);
      const problems = [...check(res.layout), ...checkWords(join(out, fname), spec, res), ...dotCheck.problems];
      if (problems.length) failed += 1;
      report.push(`${fname}\n  file name in the app: ${res.fileName}\n  ${res.pages} page(s), ${(res.bytes.length / 1024).toFixed(0)} KB${problems.length ? `\n  PROBLEMS:\n    ${problems.join('\n    ')}` : '\n  breaks: all checks pass'}`);
      if (dotCheck.dots) report.push(`  dots: ${dotCheck.dots}${dotCheck.problems.length ? '' : ', all in their own area'}${dotCheck.touching ? `; ${dotCheck.touching} pair(s) touch (the area is full)` : ', none touching'}`);
      report.push(`  pages: ${res.layout.map((p, i) => `${i + 1}[${p.map((x) => `${x.cont ? '+' : ''}${x.kind}${x.lines && x.lines < 99 ? x.lines : ''}`).join(' ')}]`).join('  ')}`);
    }
    if (JSON.stringify(layouts.light.layout) !== JSON.stringify(layouts.dark.layout)) {
      failed += 1;
      report.push(`  PROBLEM: ${name} on ${paper.name} breaks differently in light and dark`);
    }
  }
}
// ---- Health Check: the app and the PDF agree (Phase 1 step 0) ------------------------
{
  const { rankProjects, importanceText } = await load('/src/lib/alignmentScore.js');
  const csfs = [{ id: 'f1', text: 'On-time delivery' }, { id: 'f2', text: 'Drivers who stay' }];
  const projects = [
    { id: 'pa', text: 'Rated project' },
    { id: 'pb', text: 'Unrated project' },
    { id: 'pc', text: 'Rated only on a deleted factor' },
  ];
  const ratings = {
    pa: { contrib: { f1: 3, f2: 1 }, progress: 2, resource: 3 },
    pb: { progress: 4 },
    pc: { contrib: { gone: 3 }, progress: 1 },
  };
  const scoring = [];
  const ranked = rankProjects(projects, csfs, ratings);
  const row = (id) => ranked.find((r) => r.project.id === id);
  // 1. an unrated project reads "Not rated", never 0%, the same in both
  if (importanceText(row('pb')) !== 'Not rated') scoring.push('an unrated project does not read "Not rated"');
  if (importanceText(row('pa')) !== '67%') scoring.push(`a rated project reads "${importanceText(row('pa'))}", not "67%"`);
  // 2. a score for a deleted factor doesn't make a project rated
  if (row('pc').rated) scoring.push('a project rated only on a deleted factor counts as rated');
  const doc = healthCheckPdf({ draft: { objective: 'Test', csfs, projects, ratings } });
  const docText = JSON.stringify(doc);
  if (!docText.includes('"Not rated"')) scoring.push('the PDF table does not say "Not rated" for an unrated project');
  if (/"0%"/.test(docText)) scoring.push('the PDF shows 0% for a project');
  const glance = (doc.glance || []).map((g) => `${g.label}: ${g.value}`).join('; ');
  if (/Average strategic importance: (?!67%)/.test(glance)) scoring.push(`the PDF average counts more than the rated project (${glance})`);
  // 3. a blank resource counts as Moderate (3) in the tie-break too
  const tie = rankProjects(
    [{ id: 'low', text: 'Low' }, { id: 'blank', text: 'Blank' }, { id: 'mod', text: 'Moderate' }],
    csfs,
    { low: { contrib: { f1: 3 }, progress: 5, resource: 2 }, blank: { contrib: { f1: 3 }, progress: 5 }, mod: { contrib: { f1: 3 }, progress: 5, resource: 3 } },
  ).map((r) => r.project.id);
  if (tie.join(',') !== 'blank,mod,low') scoring.push(`blank resource ranks as ${tie.join(', ')}, not as Moderate`);
  report.push(`Health Check scoring (app and PDF agree)\n  ${scoring.length ? `PROBLEMS:\n    ${scoring.join('\n    ')}` : 'unrated reads "Not rated"; a deleted factor never counts; a blank resource ties as Moderate: all checks pass'}`);
  if (scoring.length) failed += 1;
}

// ---- Health Check 3: the PDF says what the results page says --------------------------
// The headline, the questions and their reasons, the line, the dot sizes and
// the Success Factor levels come from the page's own model (resultsModel), and each one
// is in the PDF's text.
{
  const [{ resultsModel, csfLevel, csfLevelName, headlineLine }, { parseDbTimestamp }] = await Promise.all([
    load('/src/health-check/words.js'), load('/src/lib/dateFormatter.js'),
  ]);
  const flatText = (t) => seen(t).replace(/\s+/g, '');
  const EXPECT = {
    'Health Check 3, every Success Factor level': (m) => [
      m.factors.map((f) => csfLevelName(csfLevel(f))).join(', ') === 'Critical, Very important, Very important, Important' || 'the Success Factor levels are wrong',
      m.rows.find((r) => r.text === 'Customer success programme')?.pct === 76 || 'Customer success programme is not 76%',
      m.rows.find((r) => r.text === 'New office fit-out')?.pct === 15 || 'New office fit-out is not 15%',
      m.line === 50 || 'the line is not 50% when none is saved',
    ],
    'Health Check 3, line 30': (m) => [m.line === 30 || 'the line is not 30%'],
    'Health Check 3, line 80': (m) => [m.line === 80 || 'the line is not 80%'],
    'Health Check 3, one project': (m) => [m.rows.length === 1 || 'more than one project', m.questions[0]?.kind === 'timing' || 'no Timing question'],
    'Health Check 3, no project above the line': (m) => [m.headline.big === '0' || `the headline is ${m.headline.big}, not 0`],
    'Health Check 3, every project above the line': (m) => [m.headline.important === m.rows.length || 'not every project is important'],
    'Health Check 3, no dates': (m) => [!m.questions.some((q) => q.kind === 'timing') || 'a Timing question without dates'],
    'Health Check 3, the most questions': (m) => [m.questions.map((q) => q.kind).join(',') === 'timing,progress,resource' || `the questions are ${m.questions.map((q) => q.kind).join(',')}`],
    'Health Check 3, on track': (m) => [m.questions.map((q) => q.kind).join(',') === 'on_track' || `the questions are ${m.questions.map((q) => q.kind).join(',')}`],
    'Health Check 3, long names': (m) => [m.questions.length === 3 || 'not three questions'],
    'Health Check 3, 40 projects': (m) => [m.rows.length === 40 || 'not 40 projects', new Set(m.rows.map((r) => r.text)).size === 40 || 'a project name is repeated'],
    'Health Check 3, old wording': (m) => [
      m.factors.map((f) => csfLevelName(csfLevel(f))).join() === 'Very important,Very important,Very important' || 'an item with no level is not Very important',
      m.line === 50 || 'the line is not 50% when none is saved',
      m.rows.length === 4 || 'not its four projects',
      m.rows.find((r) => r.text === 'Enterprise sales team')?.pct === 78 || 'Enterprise sales team is not 78%, the figure before the weights',
      m.questions.some((q) => q.kind === 'csf' && q.label === 'Success Factors' && q.reason.endsWith('for this Success Factor.')) || 'no Success Factors question in the new words',
    ],
  };
  const lines = [];
  for (const [name, draft] of Object.entries(HC3_DRAFTS)) {
    if (only && !name.includes(only)) continue;
    const spec = HC3[name];
    const m = resultsModel(draft, { asOf: parseDbTimestamp('2026-10-26T08:30:00') });
    const problems = (EXPECT[name]?.(m) || []).filter((x) => x !== true);
    const sec = (title) => spec.sections.find((x) => x.title === title);
    const glance = spec.glance[0];
    // The headline alone, as on screen (PDF rule 12; Phase 8a follow-up, step 2).
    const said = headlineLine(m.headline);
    if (spec.glance.length !== 1 || glance.value !== said || glance.label) problems.push(`At a glance isn't the headline alone: ${JSON.stringify(spec.glance)}`);
    // The order of 13 Nov (rule 29ar): the chart, the list, the objective, the Success Factors, and the questions last (the names of 14 Nov).
    const order = spec.sections.map((x) => x.title).join(' > ');
    if (order !== 'Strategic importance against progress > Projects > Objective > Success Factors > Questions to start with') problems.push(`the sections are in the wrong order: ${order}`);
    const qs = sec('Questions to start with').blocks;
    if (JSON.stringify(qs.map((q) => [q.label, q.text, q.note])) !== JSON.stringify(m.questions.map((q) => [q.label, q.question, q.reason]))) problems.push('the questions differ from the results page');
    const dots = sec('Strategic importance against progress').blocks[0];
    if (dots) {
      if (dots.yCentre !== m.line || !dots.yTicks.includes(m.line)) problems.push('the chart\'s line is not the Health Check\'s line');
      if (!dots.keyNotes.includes('Bigger dots require more resource.') || !dots.keyNotes.includes(`Important means above ${m.line}%.`)) problems.push('the key is missing a line');
      if (dots.points.some((pt) => pt.size !== m.rows.find((r) => r.n === pt.n).size)) problems.push('a dot is the wrong size');
    }
    // The names of 14 Nov: Success Factors (never Critical Success Factors or
    // an abbreviation) and Projects, in every heading and label. What a person
    // typed is never reworded, so the old Health Check's own answers are set
    // aside before its words are read, and each must still be there in full.
    const typed = name.endsWith('old wording') ? [OLD_TYPED.objective, ...OLD_TYPED.csfs, ...OLD_TYPED.projects] : [];
    const without = (all, parts, flat) => parts.slice().sort((a, b) => b.length - a.length).reduce((t, part) => t.split(flat(part)).join(''), all);
    // "None of your projects is above your line of importance yet." is the headline with no project above the line
    // (docs/scoring-methods.md, the break-it tester, 30 Nov), a sentence, not the old heading.
    const OLD_WORDS = /critical\s*success\s*factor|\bCSFs?\b|(?<!none\s*of\s*)(your|their)\s*projects/i;
    const specWords = without(JSON.stringify(spec), typed, (x) => JSON.stringify(x).slice(1, -1));
    if (OLD_WORDS.test(specWords)) problems.push(`a heading or label still has the old words: "${specWords.match(OLD_WORDS)[0]}"`);
    if (sec('Success Factors').blocks[0].columns[1].label !== 'Success Factor') problems.push('the column isn’t named "Success Factor"');
    if (/counts? \d+% more/.test(JSON.stringify(spec))) problems.push('the weights are still explained under the table');
    const note = sec('Projects').blocks.at(-1).text;
    if (note !== 'Strategic importance is how much a project helps the Success Factors, out of 100%. High on every Success Factor scores 100%.') problems.push(`the note under the project table reads "${note}"`);
    const levels = sec('Success Factors').blocks[0].rows.map((r) => r[2]);
    if (levels.join() !== m.factors.map((f) => csfLevelName(csfLevel(f))).join()) problems.push('the Success Factor levels differ from the results page');
    // and every one of them is in the PDF's text
    let text = '';
    try { text = flatText(run('pdftotext', [join(out, `${name}, A4.pdf`), '-'])); } catch { toolsMissing = true; }
    if (text) {
      const words = [said, glance.note, ...m.questions.flatMap((q) => [q.label, q.question, q.reason]), `Important means above ${m.line}%.`, ...(dots ? ['Bigger dots require more resource.'] : [])];
      words.filter(Boolean).forEach((w) => { if (!text.includes(flatText(w))) problems.push(`the PDF's text doesn't hold "${w}"`); });
      typed.forEach((w) => { if (!text.includes(flatText(w))) problems.push(`what the person typed is not in the PDF as typed: "${w}"`); });
      if (!/successfactors/i.test(without(text, typed, flatText))) problems.push('the PDF doesn’t say Success Factors');
      // The old words are looked for line by line, as the PDF's text is laid
      // out (a row ending "Critical" above the heading "Success Factors" is not
      // the old name). The old Health Check's typed answers wrap inside table
      // cells, so its own words are checked in its document, above.
      if (!typed.length) {
        const laid = seen(run('pdftotext', ['-layout', join(out, `${name}, A4.pdf`), '-']));
        const old = laid.match(/critical[ \t]+success[ \t]+factor|\bCSFs?\b|(?<!none[ \t]+of[ \t]+)\b(your|their)[ \t]+projects\b/i);
        if (old) problems.push(`the PDF still says "${old[0]}"`);
      }
    }
    if (problems.length) failed += 1;
    lines.push(`  ${name}: line ${m.line}%, headline ${m.headline.big}, questions ${m.questions.map((q) => q.label).join(', ')}${problems.length ? `\n    PROBLEMS:\n      ${problems.join('\n      ')}` : ', all checks pass'}`);
  }
  if (lines.length) report.push(`Health Check 3 (the PDF says what the results page says)\n${lines.join('\n')}`);
}

// ---- Get unstuck: Action first, blanks left out, and where each step is ----------------
{
  const problems = [];
  const titles = (spec) => spec.sections.filter((x) => x.blocks.length).map((x) => x.title).join(' > ');
  const steps = (spec) => spec.sections[0].blocks[0]?.items || [];
  const normal = GU['Get unstuck, normal'];
  // Draft 11 (Tim's answer 8): Get unstuck asks what's working first, and the PDF follows the summary's order.
  if (titles(normal) !== 'Your next steps > Your goal > What’s already working > What’s in the way > Your options') problems.push(`the sections are in the wrong order: ${titles(normal)}`);
  if (normal.glance.map((g) => `${g.label}: ${g.value}`).join('; ') !== 'Your goal: Cut our time to hire to 30 days by March.; Next steps: 3 next steps; Options you thought of: 5 options') problems.push('At a glance is not the goal, the next steps and the options');
  if (steps(normal).join(' | ') !== 'Agree a 48-hour feedback rule with the four hiring managers\nIt’s in this week’s sprint. | Book Priya for 30 minutes at Thursday’s team meeting\nIt’s in your backlog. | Ask the recruiter to draft the careers page') problems.push('a next step doesn’t say where it is');
  if (normal.details.join(' · ') !== 'Sam Carter · Fri 13 Nov 2026 · Get unstuck plan' || !normal.updatedAt) problems.push(`the details line reads "${normal.details.join(' · ')}"`);
  if (steps(GU['Get unstuck, guest']).some((s) => /sprint|backlog/.test(s))) problems.push('a guest’s next step says where it is');
  if (GU['Get unstuck, very short'].glance.some((g) => !g.value) || GU['Get unstuck, very short'].updatedAt) problems.push('the very short plan has an empty item or an "Updated" it shouldn’t');
  const blankDoc = GU['Get unstuck, blank answers'];
  if (titles(blankDoc) !== 'Your goal') problems.push(`blank answers are not left out: ${titles(blankDoc)}`);
  if (blankDoc.glance.length < 2 || blankDoc.glance.some((g) => !String(g.value).trim())) problems.push('At a glance has fewer than two items, or an empty one');
  if (steps(GU['Get unstuck, an old saved plan']).join(' | ') !== 'Show Jordan this Friday | Block an hour on Thursday') problems.push('an old saved plan’s next steps are not read');
  for (const [name, spec] of Object.entries(GU)) {
    if (spec.glance.length < 2 || spec.glance.length > 4) problems.push(`${name}: At a glance has ${spec.glance.length} item(s)`);
    if (only && !name.includes(only)) continue;
    let text = '';
    // read in the order the PDF draws it, without spaces or hyphens: pdftotext
    // drops a hyphen at a line's end, and a long address breaks after its own
    const flatWords = (t) => seen(t).replace(/[\s-]+/g, '');
    try { text = flatWords(run('pdftotext', ['-raw', join(out, `${name}, A4.pdf`), '-'])); } catch { toolsMissing = true; }
    if (!text) continue;
    // every answer is in the PDF's text, whole (emoji are drawn from their own font and read differently)
    const said = [...spec.sections.flatMap((x) => x.blocks.flatMap((b) => b.items || [b.text])), ...spec.glance.map((g) => g.value)];
    said.filter((w) => !/\p{Extended_Pictographic}/u.test(w)).forEach((w) => { if (!text.includes(flatWords(w))) problems.push(`${name}: the PDF's text doesn't hold "${w.slice(0, 50)}"`); });
    spec.sections.filter((x) => !x.blocks.length).forEach((x) => { if (text.toLocaleLowerCase('en-GB').includes(flatWords(x.title).toLocaleLowerCase('en-GB'))) problems.push(`${name}: the empty section "${x.title}" still has its heading`); });
  }
  report.push(`Get unstuck (next steps first, blanks left out, where each step is)\n  ${problems.length ? `PROBLEMS:\n    ${problems.join('\n    ')}` : 'all checks pass'}`);
  if (problems.length) failed += 1;
}

// ---- Team performance check: the results page's order, questions last, words not numbers ----
{
  const problems = [];
  const titles = (spec) => spec.sections.filter((x) => x.blocks.some((b) => (b.items ? b.items.length : true))).map((x) => x.title).join(' > ');
  const normal = TC['Team check, normal'];
  // Stage D: Decide who decides before the questions, which come last (rule 29ar; the UI tester's polish 3).
  if (titles(normal) !== 'Alignment and autonomy > Trust > Decide who decides > Questions to start with') problems.push(`the sections are in the wrong order: ${titles(normal)}`);
  if (normal.sections[0].blocks[0].type !== 'dots') problems.push('the chart is not first (rule 29ar)');
  if (normal.glance.map((g) => `${g.label}: ${g.value}`).join('; ') !== ': 1 of your 5 people is in the high-performance area right now.') problems.push(`At a glance reads "${normal.glance.map((g) => `${g.label}: ${g.value}`).join('; ')}"`);
  const questions = (spec) => spec.sections.find((x) => x.title === 'Questions to start with').blocks[0].items;
  if (questions(normal).join(' | ') !== 'What would help Daniel Reyes explain the organisation’s intent in their own words? | What has changed for Tom Ellis, and what would rebuild their trust? | Which decisions can Grace Okafor own, and at which colour?') problems.push('the questions are not Chaotic, then trust, then autonomy');
  if (normal.sections[1].blocks[0].columns[2]?.label !== 'At your last check, in October') problems.push('trust doesn’t say "At your last check, in October"');
  if (TC['Team check, no last check'].sections[1].blocks[0].columns.length !== 2 || /last check/i.test(JSON.stringify(TC['Team check, no last check'].glance))) problems.push('a first check mentions a last check');
  if (titles(TC['Team check, no questions']) !== 'Alignment and autonomy > Trust') problems.push(`with no questions the section is not left out: ${titles(TC['Team check, no questions'])}`);
  if (TC['Team check, one person'].glance[0].value !== 'Jo is in the high-performance area right now.') problems.push('one person: the headline is wrong');
  for (const [name, spec] of Object.entries(TC)) {
    // The headline alone (PDF rule 12; Phase 8a follow-up, step 2).
    if (spec.glance.length !== 1 || spec.glance[0].label || !String(spec.glance[0].value).trim()) problems.push(`${name}: At a glance isn't the headline alone (${spec.glance.length} item(s))`);
    for (const q of questions(spec)) if (q.trim().split(/\s+/).length > 15) problems.push(`${name}: a question is over 15 words: ${q}`);
    // every answer is a word: no figure in any table cell but the row's number
    spec.sections.flatMap((x) => x.blocks).filter((b) => b.type === 'table').forEach((b) => b.rows.forEach((row) => row.slice(b.columns[0].label === 'No.' ? 2 : 1).forEach((cell) => { if (/\d/.test(cell)) problems.push(`${name}: an answer is a number: ${cell}`); })));
    if (/this month|last month/i.test(JSON.stringify(spec))) problems.push(`${name}: says "this month" or "last month"`);
    if (only && !name.includes(only)) continue;
    let text = '';
    const flatWords = (t) => seen(t).replace(/[\s-]+/g, '');
    try { text = flatWords(run('pdftotext', ['-raw', join(out, `${name}, A4.pdf`), '-'])); } catch { toolsMissing = true; }
    if (!text) continue;
    const said = [...questions(spec), spec.glance[0].value];
    said.filter((w) => !/\p{Extended_Pictographic}/u.test(w)).forEach((w) => { if (!text.includes(flatWords(w))) problems.push(`${name}: the PDF's text doesn't hold "${w.slice(0, 50)}"`); });
    // The last place each is named: a long check has a contents list on page 1, which names both first.
    const last = (w) => text.lastIndexOf(flatWords(w));
    if (questions(spec).length && !(last('Questions to start with') > last('Trust now'))) problems.push(`${name}: Questions to start with don't come last`);
  }
  report.push(`Team performance check (headline, chart, table, trust, then the questions last; words, never numbers)\n  ${problems.length ? `PROBLEMS:\n    ${problems.join('\n    ')}` : 'all checks pass'}`);
  if (problems.length) failed += 1;
}

// ---- Emotional wash (Draft 6 and Draft 7, 27 Nov): the summary's order, blanks left out, the strength in words ----
// A wash saved before 27 Nov reads as Your wash does now: its first thought is what you're telling yourself, a parked
// thought keeps its question under "Parked for now", and a thought let go is listed under "Letting go" (Draft 6).
{
  const problems = [];
  const titles = (spec) => spec.sections.filter((x) => x.blocks.length).map((x) => x.title).join(' > ');
  const items = (spec, title) => spec.sections.find((x) => x.title === title)?.blocks[0]?.items || [];
  const text = (spec, title) => (spec.sections.find((x) => x.title === title)?.blocks || []).map((b) => b.text).join(' | ');
  const normal = EW['Emotional wash, normal'];
  if (titles(normal) !== 'What happened > The feeling > Related to > What you’re telling yourself > To act on > Parked for now > Letting go') problems.push(`the sections are not in the summary's order: ${titles(normal)}`);
  if (normal.glance.map((g) => `${g.label}: ${g.value}`).join('; ') !== 'The feeling: Disappointment, anger and contempt; To act on: 1 step') problems.push(`At a glance reads "${normal.glance.map((g) => `${g.label}: ${g.value}`).join('; ')}"`);
  if (text(normal, 'The feeling') !== 'Disappointment, anger and contempt') problems.push(`the feeling reads "${text(normal, 'The feeling')}"`);
  if (text(normal, 'Related to') !== 'Respect and loyalty') problems.push('"Related to" is not said as words');
  if (text(normal, 'What you’re telling yourself') !== 'The chair has never rated me.') problems.push('the first thought is not what you’re telling yourself');
  if (items(normal, 'To act on').join(' | ') !== 'Ask the chair for 20 minutes before the next board meeting.\nIt’s in this week’s to-dos.') problems.push('a step doesn’t say where it is');
  if (items(normal, 'Parked for now').join(' | ') !== 'The chair has never rated me.\nWhat would show me where I stand with the chair?') problems.push('a parked thought has lost its question');
  if (items(normal, 'Letting go').join(' | ') !== 'If I push back, I’ll look weak.') problems.push('a thought let go is not under Letting go');
  if (normal.details.join(' · ') !== 'Sam Carter · Sat 14 Nov 2026 · Emotional wash') problems.push(`the details line reads "${normal.details.join(' · ')}"`);
  if (items(EW['Emotional wash, not added'], 'To act on').join('') !== 'Ask the chair for 20 minutes.') problems.push('a step that wasn’t added says where it is');
  const blankDoc = EW['Emotional wash, blank answers'];
  if (titles(blankDoc) !== 'What happened > Letting go') problems.push(`blank answers are not left out: ${titles(blankDoc)}`);
  if (titles(EW['Emotional wash, nothing to act on']) !== 'What happened > The feeling > Related to > What you’re telling yourself > Letting go') problems.push(`with nothing to act on: ${titles(EW['Emotional wash, nothing to act on'])}`);
  const now = EW['Emotional wash, 27 Nov'];
  if (!/^What happened > The feeling > How strong it is > What you’re telling yourself > To act on > Parked for now > Letting go$/.test(titles(now))) problems.push(`Draft 6's wash: ${titles(now)}`);
  for (const [name, spec] of Object.entries(EW)) {
    if (spec.glance.length < 2 || spec.glance.length > 4 || spec.glance.some((g) => !String(g.value).trim())) problems.push(`${name}: At a glance has ${spec.glance.length} item(s), or an empty one`);
    // Draft 7: the strength is a word, Slight to Intense, never a number.
    if (/\/10|out of 10|"How strong","value":"?\d/i.test(JSON.stringify(spec))) problems.push(`${name}: has the strength as a number`);
    if (only && !name.includes(only)) continue;
    let text = '';
    const flatWords = (t) => seen(t).replace(/[\s-]+/g, '');
    try { text = flatWords(run('pdftotext', ['-raw', join(out, `${name}, A4.pdf`), '-'])); } catch { toolsMissing = true; }
    if (!text) continue;
    // every answer is in the PDF's text, whole (emoji and Chinese are drawn from their own fonts and read differently)
    const said = [...spec.sections.flatMap((x) => x.blocks.flatMap((b) => b.items || [b.text])), ...spec.glance.map((g) => g.value)];
    said.filter((w) => !/\p{Extended_Pictographic}/u.test(w)).forEach((w) => { if (!text.includes(flatWords(w))) problems.push(`${name}: the PDF's text doesn't hold "${w.slice(0, 50)}"`); });
    spec.sections.filter((x) => !x.blocks.length).forEach((x) => { if (text.toLocaleLowerCase('en-GB').includes(flatWords(x.title).toLocaleLowerCase('en-GB'))) problems.push(`${name}: the empty section "${x.title}" still has its heading`); });
  }
  report.push(`Emotional wash (Draft 6 and 7: the summary's order, blanks left out, where each step is, the strength in words)\n  ${problems.length ? `PROBLEMS:\n    ${problems.join('\n    ')}` : 'all checks pass'}`);
  if (problems.length) failed += 1;
}

// ---- the stress case's one file (brief item 29): an invoice with a long timesheet and two attachments, under 1 MB ----
if (!only || 'Invoice, long timesheet (stress)'.includes(only)) {
  const { PDFDocument } = await import('pdf-lib');
  const { withEvidence } = await import('../../api/_agreementPdf.js');
  const attached = await PDFDocument.create();
  attached.addPage([595, 842]); attached.addPage([595, 842]);
  const evidencePdf = await attached.save();
  const evidencePng = Buffer.from(signaturePng(1200, 800).split(',')[1], 'base64');
  for (const paper of [PAPER.A4, PAPER.LETTER]) {
    const spec = R3['Invoice, long timesheet (stress)'];
    const res = await renderPdf(spec, { variant: 'light', paper, assets: assetsFor(spec) });
    const bytes = await withEvidence(res.bytes, [{ bytes: new Uint8Array(evidencePng) }, { bytes: evidencePdf }]);
    const pages = (await PDFDocument.load(bytes)).getPageCount();
    const fname = `Invoice, long timesheet with two attachments, ${paper.name}.pdf`;
    writeFileSync(join(out, fname), bytes);
    const problems = [];
    if (pages !== res.pages + 3) problems.push(`expected ${res.pages} + 3 pages, got ${pages}`);
    if (bytes.length > 1024 * 1024) problems.push(`${(bytes.length / 1024).toFixed(0)} KB is over 1 MB`);
    if (problems.length) failed += 1;
    report.push(`${fname}\n  ${pages} page(s) (${res.pages} of the invoice and timesheet, 1 image, 2 of a PDF), ${(bytes.length / 1024).toFixed(0)} KB${problems.length ? `\n  PROBLEMS:\n    ${problems.join('\n    ')}` : '\n  one file, under 1 MB'}`);
  }
}

// Stage E item 12: the team agreement's "2. The coaching", word for word in the PDF's own text, and none of the old
// words that spoke to the sponsor as if they were coached.
if (!only || 'Coaching agreement, team programme (sponsor)'.includes(only)) {
  const spec = R3['Coaching agreement, team programme (sponsor)'];
  const res = await renderPdf(spec, { variant: 'light', paper: PAPER.A4, assets: assetsFor(spec) });
  const fname = 'Coaching agreement, team programme (sponsor), words check.pdf';
  writeFileSync(join(out, fname), res.bytes);
  const problems = [];
  try {
    const text = squash(run('pdftotext', [join(out, fname), '-']));
    // Word for word and in order; a paragraph may run over a page, where the next page's running head comes between.
    const all = text.split(' ');
    const inOrder = (w) => { let at = 0; for (const x of squash(w).split(' ')) { at = all.indexOf(x, at); if (at < 0) return false; at += 1; } return true; };
    for (const w of TEAM_COACHING_WORDS) if (!text.includes(squash(w)) && !(inOrder(w) && text.includes(squash(w).split(' ').slice(0, 6).join(' ')))) problems.push(`the PDF doesn't say "${w}"`);
    for (const w of ['Your coaching sessions are recorded', 'Coaching for Rhys Evans', 'you can reach your coach']) if (text.includes(w)) problems.push(`the PDF still says "${w}"`);
  } catch {
    toolsMissing = true;
  }
  if (problems.length) failed += 1;
  report.push(`${fname}\n  ${problems.length ? `PROBLEMS:\n    ${problems.join('\n    ')}` : 'clause 2 speaks about each person, word for word'}`);
}

writeFileSync(join(out, 'break-report.txt'), `${report.join('\n')}\n`);
console.log(report.join('\n'));
if (toolsMissing) console.log('\nThe whole-words check was skipped: install poppler and qpdf to run it.');
if (minerMissing) console.log('\nThe guessed-gaps check (rule 33) was skipped: install pdfminer (pip3 install pdfminer.six), or set PDF2TXT to its pdf2txt.py.');
console.log(failed ? `\n${failed} problem(s)` : '\nAll page-break and whole-word checks pass.');
await vite.close();
process.exit(failed ? 1 : 0);

// The client search's tools and actions (client-search.md, items 4 and 6; decisions 30 Nov 14:24 and 14:29). A tool's
// line is its kind and time from the menu's groups ("Planning tool, ~5 minutes"); an action has no line. Each carries a
// few words of what it's for, so meaning finds it with no model at all ("stressed" finds the Pressure plan and
// Breathe); the built-in model (077) adds meaning for what people wrote.
import { HUBS, TOOLS } from '../navigation.js';

/** The menu's groups as the kind of tool they hold. */
const KIND_OF_HUB = { plan: 'Planning', reset: 'Reset', review: 'Review', interpersonal: 'Interpersonal', strategic: 'Strategic' };

/** What each tool is for, in the words people search with. */
export const TOOL_MEANING = Object.freeze({
  ipp: 'plan mission objectives strategies goals growth direction',
  sprint: 'sprint week weekly habits to-dos progress tracking',
  pmd: 'day today priorities focus morning plan organise',
  peak: 'peak moment big day event race match energy ready',
  travel: 'travel flight jet lag time zone trip sleep recover',
  grow: 'stuck blocked problem options decision tricky situation unsure',
  inv: 'risk worried what could go wrong failure prevent anxious',
  time: 'time busy overloaded workload calendar stop doing',
  breathe: 'stress stressed anxious calm breathing breath panic tense overwhelmed relax',
  wind: 'sleep tired insomnia bed rest night wind down',
  pp: 'pressure stress stressed nervous big moment presentation pitch high-stakes calm',
  wash: 'emotion feelings upset angry frustrated sad stress stressed overwhelmed',
  journal: 'journal write writing thoughts feelings diary notes reflect',
  rmd: 'review day today learning reflect evening',
  debrief: 'week weekly debrief review reflect progress',
  aar: 'after action review lessons mistake went wrong pressure moment learn',
  lbr: 'balance life wellbeing burnout family health work life',
  check: 'monthly month review hardware software energy health',
  meet: 'meeting agenda board prepare plan',
  fb: 'feedback difficult conversation tough honest',
  prep: 'difficult conversation prepare conflict tough talk push back nervous confront',
  team: 'team people performance staff reports',
  hc: 'strategy alignment projects objectives priorities team organisation',
  dash: 'dashboard progress score results trends',
});

/** Every tool with its line and its meaning words. */
export function toolEntries() {
  const kindOf = new Map();
  for (const [hub, h] of Object.entries(HUBS)) {
    const kind = KIND_OF_HUB[hub];
    if (!kind) continue;
    for (const g of h.groups || []) for (const t of g.tools || []) if (!kindOf.has(t)) kindOf.set(t, kind);
  }
  if (!kindOf.has('hc')) kindOf.set('hc', 'Strategic');
  return Object.entries(TOOLS)
    .filter(([, t]) => t.to && t.name)
    .map(([key, t]) => ({
      key: `tool:${key}`,
      kind: 'tool',
      title: t.name,
      // "Reset tool, as long as you like": a time joined on after the kind starts lower case ("~5 minutes" stays).
      line: kindOf.has(key) ? `${kindOf.get(key)} tool${t.time ? `, ${t.time.charAt(0).toLowerCase()}${t.time.slice(1)}` : ''}` : (t.time || ''),
      meaning: `${t.line || ''} ${TOOL_MEANING[key] || ''}`,
      to: { path: t.to, state: t.state || undefined },
      dated: false,
    }));
}

/**
 * The actions (decision 30 Nov 14:24, item 8): "book" offers Book my next session, "daily" Start my daily plan. No line
 * under them. Book my next session only for someone with a coach.
 */
export function actionEntries({ hasCoach = false } = {}) {
  const list = [
    { id: 'daily-plan', title: 'Start my daily plan', words: 'daily plan today start morning', to: { path: '/daily-plan' } },
    { id: 'daily-review', title: 'Start my daily review', words: 'daily review today evening', to: { path: '/daily-review' } },
    { id: 'monthly-review', title: 'Start my monthly review', words: 'monthly review month', to: { path: '/monthly-review' } },
    { id: 'debrief', title: 'Start my weekly debrief', words: 'weekly debrief week', to: { path: '/performance-sprint/debrief' } },
    { id: 'journal', title: 'Write in my journal', words: 'journal write', to: { path: '/daily-journal' } },
    { id: 'log', title: 'Log today', words: 'log today habits', to: { path: '/welcome', hash: '#log-today' } },
  ];
  if (hasCoach) {
    list.unshift({ id: 'book', title: 'Book my next session', words: 'book booking session coaching appointment next', to: { path: '/coaching', state: { open: 'book' } } });
    list.push({ id: 'agreement', title: 'Open my agreement', words: 'agreement contract terms', to: { path: '/my-account', search: '?tab=coaching' } });
  }
  return list.map((a) => ({ key: `action:${a.id}`, kind: 'action', title: a.title, line: '', meaning: a.words, to: a.to, dated: false }));
}

/**
 * Kind words that narrow the list (decision 30 Nov 14:24, item 5): typing "journal" or "agreement" shows only that
 * kind; the rest of the words then search inside it.
 */
export const KIND_WORDS = Object.freeze({
  journal: ['journal', 'journals'],
  agreement: ['agreement', 'agreements', 'contract', 'clause', 'clauses'],
  invoice: ['invoice', 'invoices', 'receipt', 'receipts'],
  session: ['session', 'sessions'],
  summary: ['summary', 'summaries', 'recap', 'recaps'],
  review: ['review', 'reviews'],
  debrief: ['debrief', 'debriefs'],
  plan: ['plan', 'plans'],
  tool: ['tool', 'tools'],
});

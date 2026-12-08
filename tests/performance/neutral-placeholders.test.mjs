// Neutral placeholders (Tim, 7 Dec 2026, 23:41; NEXT.md "7 Dec, 23:45: no sector-specific text inside boxes").
// Placeholder text inside a box is never specific to a sector or role: it is the same for everyone and shows the
// shape of a good answer ("e.g. A result you can count, with a target and a date"), never someone's job. Role-based
// examples live only behind "See an example" (writing rule 6, experience rule 14).
//
// This reads every file in src and finds every placeholder: a `placeholder…` attribute on any element, a
// `placeholder…` key in an object, a `placeholder…` default or variable, and the constants a placeholder attribute
// names (`placeholder={INVITED_EXAMPLE}`, `placeholder={W.example}`, followed into the file they're imported from).
// It fails:
//   - a placeholder holding a role or sector word (SECTOR_WORDS: coaching, clients, team, revenue, players, squad,
//     patients, pupils, staff, board and the like), unless the box is in EXCEPTIONS with its reason;
//   - a placeholder chosen by role (`placeholder={X[role]}`, or anything naming `role` or `exampleRole`).
// EXCEPTIONS can only shrink: a line that no longer matches anything fails (`stale`).
//
// Run with npm run test:performance (or node --test tests/performance/neutral-placeholders.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'rolldown/parseAst';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Words that tie a placeholder to a sector, a role or a job. Whole words, any case. */
export const SECTOR_WORDS = [
  'coach', 'coaches', 'coaching', 'coachee', 'client', 'clients', 'team', 'teams', 'revenue', 'revenues', 'profit',
  'player', 'players', 'squad', 'squads', 'patient', 'patients', 'pupil', 'pupils', 'student', 'students', 'staff',
  'board', 'boards', 'sales', 'athlete', 'athletes', 'customer', 'customers', 'employee', 'employees', 'hire',
  'hiring', 'recruit', 'recruiting', 'recruiter', 'season', 'pre-season', 'in-season', 'match', 'league', 'cup',
  'training', 'ward', 'school', 'investor', 'investors', 'shareholder', 'shareholders', 'crm', 'enterprise',
  'physio', 'referral', 'referrals', 'marketing', 'hr', 'merger', 'ceo', 'director', 'manager', 'managers', 'chair',
  'renewal', 'club',
];

/**
 * The coach portal is used only by coaches, so its own business words (a coach, coaching, a client) name the user's
 * own work there, never a sector: "Search past clients", "Choose a coach". Every other word still fails there (a
 * client's sector: players, patients, revenue, a team).
 */
export const COACH_SIDE = ['src/pages/coach/', 'src/lib/coach/'];
export const COACH_OWN_WORDS = new Set(['coach', 'coaches', 'coaching', 'coachee', 'client', 'clients']);
const WORD = new RegExp(`(?<![\\w-])(${SECTOR_WORDS.map((w) => w.replace(/-/g, '\\-')).join('|')})(?![\\w-])`, 'i');

/** The words a placeholder string breaks the rule with, or null. */
export const sectorWord = (text, file = '') => {
  const own = COACH_SIDE.some((p) => file.startsWith(p));
  const re = new RegExp(WORD.source, 'gi');
  const words = String(text || '');
  for (let m = re.exec(words); m; m = re.exec(words)) {
    if (!(own && COACH_OWN_WORDS.has(m[1].toLowerCase()))) return m[1];
  }
  return null;
};

/**
 * Placeholders kept, each with its reason. { file, text } matches a placeholder in that file holding that text.
 * Owned by the IPP helper this cycle: the Individual Performance Plan builder's steps are another helper's this
 * cycle (cycle 4, 8 Dec); they are listed so this passes today and come out as that work lands.
 */
export const EXCEPTIONS = [
  { file: 'src/content/planBuilder.js', text: 'e.g. Build a club that develops players and wins with integrity', reason: 'Owned by the IPP helper this cycle: the builder’s Mission box, still chosen by role (MISSION_PLACEHOLDER; Tim’s neutral words: “e.g. The difference you want your work to make”).' },
  { file: 'src/content/planBuilder.js', text: 'e.g. Lead a team that delivers under pressure', reason: 'Owned by the IPP helper this cycle: the builder’s Mission box (MISSION_PLACEHOLDER).' },
];

/** Placeholder attributes chosen by role, kept with their reason (same rules as EXCEPTIONS). */
export const ROLE_EXCEPTIONS = [
  { file: 'src/pages/performance/PlanBuilder.jsx', text: 'MISSION_PLACEHOLDER[role]', reason: 'Owned by the IPP helper this cycle: the builder’s Mission step.' },
  { file: 'src/pages/performance/PlanBuilder.jsx', text: 'ideas[1]', reason: 'Owned by the IPP helper this cycle: the builder’s Strategies step, an idea from STRATEGY_IDEAS by role (“Need ideas?”).' },
  { file: 'src/pages/performance/PlanPartPanel.jsx', text: 'MISSION_PLACEHOLDER[role]', reason: 'Owned by the IPP helper this cycle: the plan’s Mission panel shares the builder’s MISSION_PLACEHOLDER.' },
];

const walkDir = (dir, out = []) => {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) walkDir(rel, out);
    else if (/\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(rel);
  }
  return out;
};

const PH = /placeholder/i;
const keyName = (k) => (k?.type === 'Identifier' || k?.type === 'JSXIdentifier' ? k.name : k?.type === 'Literal' ? String(k.value) : '');
const children = (n, fn) => {
  for (const k of Object.keys(n)) {
    if (k === 'parent') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && typeof c.type === 'string' && fn(c));
    else if (v && typeof v === 'object' && typeof v.type === 'string') fn(v);
  }
};
/** Every string a value can show: literals, and a template's fixed parts joined by "…". */
const stringsIn = (n, acc = []) => {
  if (!n || typeof n !== 'object') return acc;
  if (n.type === 'Literal' && typeof n.value === 'string') acc.push(n.value);
  else if (n.type === 'TemplateLiteral') acc.push(n.quasis.map((q) => q.value.cooked).join('…'));
  else children(n, (c) => stringsIn(c, acc));
  return acc;
};

const parsed = new Map();
function parse(file) {
  if (!parsed.has(file)) {
    const full = path.join(ROOT, file);
    let src = null; let ast = null;
    if (fs.existsSync(full)) {
      src = fs.readFileSync(full, 'utf8');
      try { ast = parseAst(src, { lang: 'jsx' }); } catch { ast = null; }
    }
    parsed.set(file, { src, ast });
  }
  return parsed.get(file);
}

/** A module path imported from `file`, as a src-relative file, or null. */
function resolveImport(file, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
  for (const c of [base, `${base}.js`, `${base}.jsx`, `${base}.mjs`, `${base}/index.js`, `${base}/index.jsx`]) {
    if (fs.existsSync(path.join(ROOT, c)) && fs.statSync(path.join(ROOT, c)).isFile()) return c;
  }
  return null;
}

/** The value a name has in a file: its own declaration, or the declaration in the file it's imported from. */
function valueOfName(file, name, seen = new Set()) {
  if (seen.has(`${file}:${name}`)) return null;
  seen.add(`${file}:${name}`);
  const { ast } = parse(file);
  if (!ast) return null;
  let found = null;
  const look = (n) => {
    if (found) return;
    if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && n.id.name === name && n.init) { found = { file, node: n.init }; return; }
    children(n, look);
  };
  look(ast.program ?? ast);
  if (found) return found;
  for (const s of (ast.program ?? ast).body || []) {
    if (s.type !== 'ImportDeclaration') continue;
    const sp = s.specifiers.find((x) => x.local?.name === name && x.type === 'ImportSpecifier');
    if (!sp) continue;
    const to = resolveImport(file, String(s.source.value));
    if (to) return valueOfName(to, keyName(sp.imported) || name, seen);
  }
  return null;
}

/** The strings a placeholder attribute's expression names: X, X.y (followed to their declarations). */
function namedStrings(file, expr) {
  if (expr.type === 'Identifier') {
    const v = valueOfName(file, expr.name);
    return v ? stringsIn(v.node) : [];
  }
  if (expr.type === 'MemberExpression' && !expr.computed && expr.object.type === 'Identifier') {
    let v = valueOfName(file, expr.object.name);
    // `const W = WORDS;` is followed to WORDS.
    for (let hops = 0; v?.node.type === 'Identifier' && hops < 4; hops += 1) v = valueOfName(v.file, v.node.name);
    // `Object.freeze({ … })` is read as its object.
    const obj = v?.node.type === 'CallExpression' && v.node.arguments[0]?.type === 'ObjectExpression' ? v.node.arguments[0] : v?.node;
    if (obj?.type !== 'ObjectExpression') return [];
    const prop = obj.properties.find((p) => p.type === 'Property' && keyName(p.key) === keyName(expr.property));
    return prop ? stringsIn(prop.value) : [];
  }
  return [];
}

/** Every placeholder in one file's source: { file, line, text } strings and { file, line, byRole } expressions. */
export function placeholdersIn(file, src, ast = null) {
  const tree = ast || (() => { try { return parseAst(src, { lang: 'jsx' }); } catch { return null; } })();
  if (!tree) return { texts: [], byRole: [] };
  if (!parsed.has(file)) parsed.set(file, { src, ast: tree }); // a fixture's own names resolve too
  const line = (at) => src.slice(0, at).split('\n').length;
  const texts = [];
  const byRole = [];
  const add = (node, strings) => strings.forEach((text) => texts.push({ file, line: line(node.start), text }));
  const visit = (n) => {
    if (n.type === 'JSXAttribute' && PH.test(keyName(n.name)) && n.value) {
      const v = n.value;
      if (v.type === 'Literal') add(n, [String(v.value)]);
      else if (v.type === 'JSXExpressionContainer') {
        const e = v.expression;
        const code = src.slice(e.start, e.end);
        add(n, stringsIn(e));
        add(n, namedStrings(file, e));
        if (/\brole\b|exampleRole/.test(code) || (e.type === 'MemberExpression' && e.computed && e.property.type === 'Identifier' && !/^(i|n|key|index)$/.test(e.property.name)) || /\bideas\[/.test(code)) {
          byRole.push({ file, line: line(n.start), text: code });
        }
      }
    } else if (n.type === 'Property' && PH.test(keyName(n.key)) && n.value?.type !== 'AssignmentPattern') add(n, stringsIn(n.value));
    else if (n.type === 'AssignmentPattern' && n.left?.type === 'Identifier' && PH.test(n.left.name)) add(n, stringsIn(n.right));
    else if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && PH.test(n.id.name)) add(n, stringsIn(n.init));
    children(n, visit);
  };
  visit(tree.program ?? tree);
  return { texts, byRole };
}

const matches = (list, item) => list.find((x) => x.file === item.file && String(item.text).includes(x.text));

function sweep() {
  const texts = [];
  const byRole = [];
  for (const file of walkDir('src')) {
    const { src, ast } = parse(file);
    if (!src || !PH.test(src)) continue;
    const found = placeholdersIn(file, src, ast);
    texts.push(...found.texts);
    byRole.push(...found.byRole);
  }
  return { texts, byRole };
}

test('the guard catches a sector or role word inside a placeholder, and lets the shape of an answer through', () => {
  assert.equal(sectorWord('e.g. Win 3 new coaching clients'), 'coaching');
  for (const bad of ['e.g. Coaching clients', 'e.g. Double recurring revenue by 2028', 'e.g. Get the squad fit', 'e.g. Fewer patients waiting', 'e.g. Lead a team that delivers', 'e.g. Prepare the board pack', 'e.g. Pre-season, In-season block 2']) {
    assert.ok(sectorWord(bad), bad);
  }
  assert.equal(sectorWord('Search past clients', 'src/pages/coach/PastClients.jsx'), null, 'the coach’s own clients, on the coach side');
  assert.equal(sectorWord('e.g. Get the squad fit', 'src/pages/coach/X.jsx'), 'squad', 'a client’s sector still fails on the coach side');
  assert.equal(sectorWord('Search past clients', 'src/pages/Home.jsx'), 'clients');
  for (const good of ['e.g. A result you can count, with a target and a date', 'e.g. The difference you want your work to make', 'e.g. A way of working you’ll keep doing', 'Search everything', 'Their name', 'e.g. Q1, Autumn', 'e.g. steps or litres']) {
    assert.equal(sectorWord(good), null, good);
  }
  const src = [
    "import { X } from './nowhere';",
    "const W = { example: 'e.g. Win 3 new coaching clients' };",
    "function A({ placeholder = 'e.g. Coaching clients' }) { return <TextBox placeholder={placeholder} />; }",
    "const B = () => <TextBox placeholder=\"e.g. Win 3 new coaching clients\" />;",
    "const C = () => <TextBox placeholder={W.example} />;",
    "const D = () => <TextBox placeholder={MAP[role]} />;",
    "const steps = [{ placeholder: 'e.g. Get the squad fit' }];",
  ].join('\n');
  const { texts, byRole } = placeholdersIn('src/fixture.jsx', src);
  const bad = texts.filter((t) => sectorWord(t.text)).map((t) => t.text);
  assert.deepEqual(bad.sort(), ['e.g. Coaching clients', 'e.g. Get the squad fit', 'e.g. Win 3 new coaching clients', 'e.g. Win 3 new coaching clients'].sort());
  assert.deepEqual(byRole.map((x) => x.text), ['MAP[role]']);
});

test('no placeholder in src names a sector, role or job (Tim, 7 Dec 23:41)', () => {
  const { texts } = sweep();
  assert.ok(texts.length > 150, `found only ${texts.length} placeholders: the sweep has stopped reading them`);
  const bad = texts.filter((t) => sectorWord(t.text, t.file) && !matches(EXCEPTIONS, t));
  assert.deepEqual(bad.map((t) => `${t.file}:${t.line} “${t.text}” (${sectorWord(t.text, t.file)})`), [],
    'A placeholder shows the shape of a good answer, the same for everyone; a role-based example goes behind “See an example”.');
});

test('no placeholder is chosen by role', () => {
  const { byRole } = sweep();
  const bad = byRole.filter((t) => !matches(ROLE_EXCEPTIONS, t));
  assert.deepEqual(bad.map((t) => `${t.file}:${t.line} {${t.text}}`), []);
});

test('every exception still matches a placeholder (the lists only shrink)', () => {
  const { texts, byRole } = sweep();
  const stale = [
    ...EXCEPTIONS.filter((x) => !texts.some((t) => t.file === x.file && t.text.includes(x.text) && sectorWord(t.text, t.file))),
    ...ROLE_EXCEPTIONS.filter((x) => !byRole.some((t) => t.file === x.file && t.text.includes(x.text))),
  ];
  assert.deepEqual(stale.map((x) => `${x.file} “${x.text}”`), []);
});

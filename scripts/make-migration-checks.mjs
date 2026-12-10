#!/usr/bin/env node
// Teaches the read-only check (supabase/check-migrations-run.sql, run by `bash scripts/go-live-migrate.sh check`) every
// migration from 093 on (NEXT.md 10 Dec 00:22, "On MERGE-READY.md" 1; cycle 32). For each migration file it picks one
// thing that migration makes first (nothing earlier made it), in this order: a table, a column, a function, a trigger;
// a migration that only makes earlier things again is listed with no extra check (its row says whether migration_log
// has it, and MISSING when it doesn't). OVERRIDES name a better mark where a migration's change is inside a function.
// It never connects to anything: it reads supabase/migrations and rewrites the block between the markers.
//
//   node scripts/make-migration-checks.mjs           prints the rows
//   node scripts/make-migration-checks.mjs --write   rewrites the block in supabase/check-migrations-run.sql
//   node scripts/make-migration-checks.mjs --check   exits 1 when the block isn't up to date (the build's check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberOf } from './make-test-migrations-bundle.mjs';

/** The SQL's top level: function and do bodies, then comments, then quoted strings taken out (comments before strings,
 * so an apostrophe in a comment, "the coach's", never swallows the statements after it). */
export const topLevel = (sql) => String(sql)
  .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, ' ')
  .replace(/--[^\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/'(?:[^']|'')*'/g, "''");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIRST = 93;
export const BEGIN = '  -- BEGIN 093 onwards: made by scripts/make-migration-checks.mjs (node scripts/make-migration-checks.mjs --write)';
export const END = '  -- END 093 onwards';

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// A change made only inside a function's body: the body says so.
export const OVERRIDES = {
  188: { what: '_link_row falls back to _cal_hours_zone', query: "select coalesce(pg_get_functiondef(to_regprocedure('public._link_row(text)')) like '%_cal_hours_zone%', false)::int as n" },
  192: { what: 'the paid alert skips stripe_history rows', query: "select coalesce(pg_get_functiondef(to_regprocedure('public._invoice_paid_note_099()')) like '%stripe_history%', false)::int as n" },
  199: { what: 'my_booking_times takes the session moved (p_session)', query: "select (to_regprocedure('public.my_booking_times(timestamptz, timestamptz, integer, uuid)') is not null)::int as n" },
};

const TABLE = /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_0-9]+)/gi;
const FUNCTION = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(/gi;
const TRIGGER = /create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+([a-z_0-9]+)\s+(?:before|after|instead)[\s\S]*?\son\s+(?:public\.)?([a-z_0-9.]+)/gi;

/** What one migration's SQL makes, at its top level. */
export function madeBy(sql) {
  const top = topLevel(sql);
  const all = (re, f) => [...top.matchAll(re)].map(f);
  const columns = [];
  for (const stmt of top.split(';')) {
    const m = /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.([a-z_0-9]+)\s+add\s+column/i.exec(stmt);
    if (!m) continue;
    for (const c of stmt.matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?([a-z_0-9]+)/gi)) columns.push(`${m[1].toLowerCase()}.${c[1].toLowerCase()}`);
  }
  // A table's own columns, made with it (so a later "add column if not exists" of one of them is never its mark).
  const tableColumns = [];
  for (const m of top.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_0-9]+)\s*\(/gi)) {
    let depth = 1; let i = m.index + m[0].length; let part = ''; const parts = [];
    for (; i < top.length && depth > 0; i += 1) {
      const ch = top[i];
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (depth === 1 && ch === ',') { parts.push(part); part = ''; } else if (depth > 0) part += ch;
    }
    parts.push(part);
    for (const p of parts) {
      const w = /^\s*([a-z_0-9]+)/i.exec(p)?.[1]?.toLowerCase();
      if (w && !['constraint', 'primary', 'unique', 'check', 'foreign', 'exclude', 'like'].includes(w)) tableColumns.push(`${m[1].toLowerCase()}.${w}`);
    }
  }
  return {
    tableColumns,
    tables: all(TABLE, (m) => m[1].toLowerCase()),
    columns,
    functions: all(FUNCTION, (m) => m[1].toLowerCase()),
    triggers: all(TRIGGER, (m) => `${m[1].toLowerCase()}@${m[2].toLowerCase().replace(/^public\./, '')}`),
  };
}

/** Every migration file with its number and name, in order (numbered files only). */
export function migrationFiles(root = ROOT) {
  const dir = path.join(root, 'supabase', 'migrations');
  return fs.readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort((a, b) => numberOf(a) - numberOf(b) || a.localeCompare(b))
    .map((f) => ({ n: numberOf(f), name: f.replace(/\.sql$/, ''), sql: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

/** One row a migration from 093 on: { n, name, what, query } (query null: nothing extra to check). */
export function checkRows(root = ROOT) {
  const seen = { tables: new Set(), columns: new Set(), functions: new Set(), triggers: new Set() };
  const rows = [];
  for (const m of migrationFiles(root)) {
    const made = madeBy(m.sql);
    if (m.n >= FIRST) {
      const fresh = (kind) => made[kind].find((x) => !seen[kind].has(x) && !(kind === 'columns' && made.tables.includes(x.split('.')[0])));
      const t = fresh('tables');
      const c = !t && fresh('columns');
      const f = !t && !c && fresh('functions');
      const g = !t && !c && !f && fresh('triggers');
      let row = { n: m.n, name: m.name, what: '', query: null };
      if (OVERRIDES[m.n]) row = { ...row, ...OVERRIDES[m.n] };
      else if (t) row = { ...row, what: `table ${t}`, query: `select (to_regclass('public.${t}') is not null)::int as n` };
      else if (c) {
        const [tb, col] = c.split('.');
        row = { ...row, what: `column ${tb}.${col}`, query: `select (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = '${tb}' and column_name = '${col}'))::int as n` };
      } else if (f) row = { ...row, what: `function ${f}`, query: `select (exists (select 1 from pg_proc where proname = '${f}' and pronamespace = 'public'::regnamespace))::int as n` };
      else if (g) {
        const [tg, on] = g.split('@');
        row = { ...row, what: `trigger ${tg} on ${on}`, query: `select (exists (select 1 from pg_trigger where tgname = '${tg}'))::int as n` };
      }
      rows.push(row);
    }
    for (const kind of Object.keys(seen)) for (const x of made[kind]) seen[kind].add(x);
    for (const x of made.tableColumns) seen.columns.add(x);
  }
  return rows;
}

/** The block's text, one VALUES row a migration, each after a comma (the row before the block is 092's). */
export function blockText(rows) {
  const lines = [BEGIN];
  for (const r of rows) {
    lines.push(`  ,(${r.n}, ${q(r.name)}, ${q(r.what || 'nothing extra to check (it makes earlier things again)')},`);
    lines.push(`   ${r.query ? q(r.query) : 'null'})`);
  }
  lines.push(END);
  return lines.join('\n');
}

/** The check file with its block made again. */
export function withBlock(text, rows) {
  const a = text.indexOf(BEGIN);
  const z = text.indexOf(END);
  if (a < 0 || z < a) throw new Error('supabase/check-migrations-run.sql has no 093 onwards block.');
  return text.slice(0, a) + blockText(rows) + text.slice(z + END.length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(ROOT, 'supabase', 'check-migrations-run.sql');
  const rows = checkRows();
  const now = fs.readFileSync(file, 'utf8');
  const next = withBlock(now, rows);
  if (process.argv.includes('--write')) { fs.writeFileSync(file, next); console.log(`Wrote ${rows.length} rows (093 to ${String(rows.at(-1).n).padStart(3, '0')}).`); }
  else if (process.argv.includes('--check')) {
    if (next !== now) { console.error('supabase/check-migrations-run.sql doesn\'t know every migration: run node scripts/make-migration-checks.mjs --write'); process.exit(1); }
    console.log(`check-migrations-run.sql knows every migration to ${String(rows.at(-1).n).padStart(3, '0')}.`);
  } else for (const r of rows) console.log(`${String(r.n).padStart(3, '0')}  ${r.what || '(recorded only)'}`);
}

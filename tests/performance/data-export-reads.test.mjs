// B57 and S18 (FK18), cycle 5: Download my data (and a locked tool's Download my entries) reads each of the person's
// tables once a page, in its own key's order, and never asks for something the database refuses: before, every table
// with no `id` column was asked by `order=id` first and refused (400), twelve refused requests an export, each one an
// entry for the errors log (100). The live check is tests/dataExport/data-export.mjs part 7 (no request refused).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MY_TABLES } from '../../src/lib/dataExport/tables.js';
import { ownRows } from '../../src/lib/dataExport/collect.js';
import { sourcesOf, TOOL_ENTRIES } from '../../src/lib/plans/toolEntries.js';

const dir = new URL('../../supabase/migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort().map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

/** A table's columns as its migrations make them: its create table body and any added columns. */
function columnsOf(table) {
  const cols = new Set();
  const create = new RegExp(`create table (?:if not exists )?(?:public\\.)?${table}\\s*\\(`, 'gi');
  for (const m of sql.matchAll(create)) {
    let depth = 1; let i = m.index + m[0].length; const start = i;
    while (i < sql.length && depth) { if (sql[i] === '(') depth += 1; else if (sql[i] === ')') depth -= 1; i += 1; }
    for (const line of sql.slice(start, i - 1).split('\n')) {
      const c = line.trim().match(/^"?([a-z_][a-z0-9_]*)"?\s+[a-z]/i);
      if (c && !/^(constraint|primary|unique|foreign|check|exclude)$/i.test(c[1])) cols.add(c[1].toLowerCase());
    }
  }
  for (const m of sql.matchAll(new RegExp(`alter table (?:if exists )?(?:only )?(?:public\\.)?${table}\\b[^;]*?add column (?:if not exists )?"?([a-z_][a-z0-9_]*)`, 'gi'))) cols.add(m[1].toLowerCase());
  return cols;
}

test('every table Download my data reads is ordered by columns it has: id, or its own key', () => {
  let found = 0;
  for (const t of MY_TABLES) {
    const cols = columnsOf(t.table);
    if (!cols.size) continue; // a table made before 024 that the baseline writes another way; the stand-in check covers it
    found += 1;
    const order = t.order || ['id'];
    for (const c of order) assert.ok(cols.has(c), `${t.table} has no ${c} column to order by (give it order: its own key)`);
    assert.ok(cols.has(t.key || 'user_id'), `${t.table} has no ${t.key || 'user_id'}`);
  }
  assert.ok(found > 50, `only ${found} tables found in the migrations`);
  // The twelve id-less tables of 8 Dec each name their own key.
  for (const name of ['session_prep', 'strategy_objectives', 'win_strategies', 'travel_away', 'travel_plan_moments', 'travel_ticks', 'day_plan_todos', 'day_plan_strategies', 'day_review_strategies', 'wheel_of_life_settings', 'person_settings', 'sharing_switches']) {
    assert.ok(MY_TABLES.find((t) => t.table === name)?.order?.length, name);
  }
});

/** A stand-in client that refuses an order by a column the table hasn't got, as PostgREST does (400, 42703). */
function fakeClient(columns, rows, asked) {
  return {
    from(table) {
      const q = { table, orders: [] };
      const b = {
        select() { return b; },
        eq() { return b; },
        order(col) { q.orders.push(col); return b; },
        async range() {
          asked.push(`${table}?order=${q.orders.join(',')}`);
          const bad = q.orders.find((c) => !columns.includes(c));
          if (bad) return { data: null, error: { code: '42703', message: `column ${table}.${bad} does not exist` } };
          return { data: rows, error: null };
        },
      };
      return b;
    },
  };
}

test('ownRows asks once, in the order it is given, and never retries a refused read', async () => {
  const asked = [];
  const rows = await ownRows(fakeClient(['user_id', 'part'], [{ user_id: 'u', part: 'plan' }], asked), 'sharing_switches', 'user_id', 'u', null, ['part']);
  assert.deepEqual(asked, ['sharing_switches?order=part']);
  assert.equal(rows.length, 1);
  // A wrong order is refused once and the table is reported as not read (null), never asked a second time.
  const again = [];
  assert.equal(await ownRows(fakeClient(['user_id'], [], again), 'travel_away', 'user_id', 'u'), null);
  assert.equal(again.length, 1);
});

test('a locked tool’s Download my entries orders each table the same way', () => {
  for (const key of Object.keys(TOOL_ENTRIES)) {
    for (const s of sourcesOf(key)) {
      const t = MY_TABLES.find((m) => m.table === s.table);
      assert.deepEqual(s.order, t?.order || ['id'], `${key}: ${s.table}`);
    }
  }
});

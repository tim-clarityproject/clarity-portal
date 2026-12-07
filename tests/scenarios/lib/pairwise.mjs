// Pairwise (all-pairs) covering arrays, seeded and deterministic, and the checker that proves a set covers every pair.
//
// A set is described by `dims`: { name: [value, ...] } in a fixed order, and `invalid(a, b)`: true when two values can't
// be true of one scenario together (pro bono and an invoice up front). Every valid pair of values from two different
// dimensions must appear together in at least one row; no row may hold an invalid pair; every value appears.
//
// The generator is a greedy AETG-style build: each new row starts from a pair not covered yet and fills the other
// dimensions, in a seeded order, with the value that covers the most new pairs; of several seeded candidates the row
// covering most is kept. It stops when every valid pair is covered. Seeded by `rng`, so the same seed gives the same
// rows on every machine and every branch.

/** mulberry32: a small seeded generator, the same numbers everywhere. */
export function rngFrom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pick: (list) => list[Math.floor(next() * list.length)],
    shuffle: (list) => { const out = [...list]; for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; },
  };
}

const key = (d1, v1, d2, v2) => (d1 < d2 ? `${d1}=${v1}|${d2}=${v2}` : `${d2}=${v2}|${d1}=${v1}`);

/** Every valid pair as a key, in a fixed order. */
export function allPairs(dims, invalid = () => false) {
  const names = Object.keys(dims);
  const out = [];
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      for (const a of dims[names[i]]) {
        for (const b of dims[names[j]]) {
          if (!invalid({ [names[i]]: a, [names[j]]: b })) out.push(key(names[i], a, names[j], b));
        }
      }
    }
  }
  return out;
}

/** Does a (partial) row break a rule? `invalid` is given the row's chosen values and answers for any pair in it. */
const breaks = (row, invalid) => {
  const names = Object.keys(row);
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      if (invalid({ [names[i]]: row[names[i]], [names[j]]: row[names[j]] })) return true;
    }
  }
  return false;
};

/** The pairs a row covers. */
export function pairsOf(row, names = Object.keys(row)) {
  const out = [];
  for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) out.push(key(names[i], row[names[i]], names[j], row[names[j]]));
  return out;
}

/** A covering array: the fewest rows this greedy build finds that cover every valid pair. */
export function coveringRows(dims, { invalid = () => false, seed = 1, candidates = 40 } = {}) {
  const rng = rngFrom(seed);
  const names = Object.keys(dims);
  const uncovered = new Set(allPairs(dims, invalid));
  const rows = [];
  let guard = 0;
  while (uncovered.size && guard < 20000) {
    guard += 1;
    let best = null;
    let bestGain = -1;
    const firstPairs = [...uncovered];
    for (let c = 0; c < candidates; c += 1) {
      // Start from an uncovered pair (seeded choice), then fill the rest in a seeded order.
      const start = firstPairs[rng.int(firstPairs.length)];
      const [[d1, v1], [d2, v2]] = start.split('|').map((p) => p.split('='));
      const row = { [d1]: v1, [d2]: v2 };
      for (const d of rng.shuffle(names.filter((n) => !(n in row)))) {
        let pick = null;
        let pickGain = -1;
        for (const v of rng.shuffle(dims[d])) {
          const trial = { ...row, [d]: v };
          if (breaks(trial, invalid)) continue;
          let gain = 0;
          for (const other of Object.keys(row)) if (uncovered.has(key(d, v, other, row[other]))) gain += 1;
          if (gain > pickGain) { pick = v; pickGain = gain; }
        }
        if (pick == null) { row[d] = undefined; break; }
        row[d] = pick;
      }
      if (Object.values(row).some((v) => v === undefined)) continue;
      const gain = pairsOf(row, names).filter((p) => uncovered.has(p)).length;
      if (gain > bestGain) { best = row; bestGain = gain; }
    }
    if (!best || bestGain <= 0) break;
    const ordered = Object.fromEntries(names.map((n) => [n, best[n]]));
    rows.push(ordered);
    for (const p of pairsOf(ordered, names)) uncovered.delete(p);
  }
  if (uncovered.size) throw new Error(`pairwise: ${uncovered.size} pairs could not be covered (first: ${[...uncovered][0]})`);
  return rows;
}

/** Seeded random mixes that keep the rules: `count` more rows. */
export function randomRows(dims, count, { invalid = () => false, seed = 2 } = {}) {
  const rng = rngFrom(seed);
  const names = Object.keys(dims);
  const rows = [];
  let tries = 0;
  while (rows.length < count && tries < count * 200) {
    tries += 1;
    const row = Object.fromEntries(names.map((n) => [n, rng.pick(dims[n])]));
    if (!breaks(row, invalid)) rows.push(row);
  }
  return rows;
}

/**
 * The proof: { values: {total, covered, missing[]}, pairs: {total, covered, missing[]}, invalidRows[] }.
 * `ok` only when every value and every valid pair is there and no row breaks a rule.
 */
export function coverage(dims, rows, invalid = () => false) {
  const names = Object.keys(dims);
  const seenValues = new Set();
  const seenPairs = new Set();
  const invalidRows = [];
  rows.forEach((r, i) => {
    for (const n of names) seenValues.add(`${n}=${r[n]}`);
    for (const p of pairsOf(r, names)) seenPairs.add(p);
    if (breaks(Object.fromEntries(names.map((n) => [n, r[n]])), invalid)) invalidRows.push(i);
  });
  const valueKeys = names.flatMap((n) => dims[n].map((v) => `${n}=${v}`));
  const missingValues = valueKeys.filter((k) => !seenValues.has(k));
  const pairs = allPairs(dims, invalid);
  const missingPairs = pairs.filter((p) => !seenPairs.has(p));
  return {
    ok: !missingValues.length && !missingPairs.length && !invalidRows.length,
    rows: rows.length,
    values: { total: valueKeys.length, covered: valueKeys.length - missingValues.length, missing: missingValues },
    pairs: { total: pairs.length, covered: pairs.length - missingPairs.length, missing: missingPairs },
    invalidRows,
  };
}

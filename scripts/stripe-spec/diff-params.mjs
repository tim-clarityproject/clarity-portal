// Two dumps from dump-params.mjs compared endpoint by endpoint: parameter paths added and removed (STRIPE-PARITY.md, Appendix B).
// Usage: node scripts/stripe-spec/diff-params.mjs old.md new.md
import fs from 'node:fs';
const read = (f) => { const m = new Map(); let ep = null; const stack = [];
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (line.startsWith('#### ')) { ep = line.slice(5); m.set(ep, new Set()); stack.length = 0; continue; }
    const r = /^( *)- `([^`]+)`/.exec(line); if (!r || !ep) continue;
    const d = r[1].length / 2; stack[d] = r[2]; stack.length = d + 1; m.get(ep).add(stack.join('.'));
  } return m; };
const a = read(process.argv[2]), b = read(process.argv[3]);
for (const ep of new Set([...a.keys(), ...b.keys()])) {
  const x = a.get(ep) || new Set(), y = b.get(ep) || new Set();
  if (!a.has(ep)) { console.log(`- **${ep}**: basil only (new endpoint).`); continue; }
  if (!b.has(ep)) { console.log(`- **${ep}**: gone in basil.`); continue; }
  const gone = [...x].filter((p) => !y.has(p)), added = [...y].filter((p) => !x.has(p));
  if (gone.length || added.length) console.log(`- **${ep}**: ${added.length ? 'added ' + added.map((p) => '`' + p + '`').join(', ') : ''}${gone.length && added.length ? '; ' : ''}${gone.length ? 'removed ' + gone.map((p) => '`' + p + '`').join(', ') : ''}.`);
}

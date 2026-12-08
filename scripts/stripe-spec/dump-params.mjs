// Stripe's OpenAPI spec, field by field (STRIPE-PARITY.md, cycle 7 h8): every form parameter of each matching endpoint,
// $ref and anyOf resolved, enums listed, nested to five levels. Reads a local copy of openapi/spec3.json from
// github.com/stripe/openapi (no network). Usage: node scripts/stripe-spec/dump-params.mjs spec3.json [path regex] [post,delete]
import fs from 'node:fs';
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const filter = process.argv[3] ? new RegExp(process.argv[3]) : /invoice|credit_note|invoiceitem/;
const methods = (process.argv[4] || 'post,delete').split(',');
const R = (s) => { while (s && s.$ref) s = s.$ref.split('/').slice(1).reduce((o,k)=>o[k], spec); return s; };
const short = (d='') => d.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').split(/(?<=\.)\s/)[0].slice(0,170);
// flatten a schema into {types, enums, props}
function flat(s) {
  s = R(s); const f = { types: [], enums: [], props: null };
  const visit = (x) => { x = R(x); if (!x) return;
    if (x.anyOf || x.oneOf) return (x.anyOf || x.oneOf).forEach(visit);
    if (x.type === 'array') { f.types.push('array of'); visit(x.items); return; }
    if (x.enum) { if (!(x.enum.length === 1 && x.enum[0] === '')) f.enums.push(...x.enum); else f.types.push("'' to clear"); return; }
    if (x.properties) f.props = { ...(f.props||{}), ...x.properties };
    if (x.type) f.types.push(x.type); };
  visit(s); return f;
}
function walk(name, s, depth, out, req) {
  const desc = R(s)?.description; const f = flat(s);
  const t = [...new Set(f.types)].join(' ').replace('array of object','array of objects');
  out.push(`${'  '.repeat(depth)}- \`${name}\`${req?' (required)':''} [${t}${f.enums.length? (t?' ':'')+'one of: '+[...new Set(f.enums)].join(', '):''}] ${short(desc)}`);
  if (f.props && depth < 5) { const rq = R(s)?.required || []; for (const [k,v] of Object.entries(f.props)) walk(k, v, depth+1, out, rq.includes(k)); }
}
for (const [path, ops] of Object.entries(spec.paths)) {
  if (!filter.test(path)) continue;
  for (const [m, op] of Object.entries(ops)) {
    if (!methods.includes(m)) continue;
    const out = [];
    const body = op.requestBody?.content?.['application/x-www-form-urlencoded']?.schema;
    const req = body?.required || [];
    for (const [k,v] of Object.entries(body?.properties || {})) if (k !== 'expand') walk(k, v, 0, out, req.includes(k));
    for (const p of op.parameters || []) if (p.in === 'query' && p.name !== 'expand') walk(p.name, p.schema, 0, out, p.required);
    console.log(`\n#### ${m.toUpperCase()} ${path}\n${short(op.description)}\n\n${out.join('\n') || '(no body parameters apart from expand)'}`);
  }
}

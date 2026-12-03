#!/usr/bin/env node
// Makes the portal plans' Products and Prices in Stripe (paid-plans-and-legal.md, Part 1), for Tim to run: in test
// mode first, then once in live mode at go-live (GO-LIVE-RUN-SHEET.md, step 25a). Never run by Claude or a test.
//
//   STRIPE_SECRET_KEY=<paste it in your own terminal> node scripts/stripe-plan-products.mjs            (a dry run)
//   STRIPE_SECRET_KEY=<test key> node scripts/stripe-plan-products.mjs --apply                          (test mode)
//   STRIPE_SECRET_KEY=<live key> node scripts/stripe-plan-products.mjs --apply --live                   (live, go-live)
//
// What it makes, from the one list the page uses (src/lib/levels.js PLANS): two Products, "The Clarity Portal, Pro"
// and "The Clarity Portal, Executive" (metadata level 'individual' and 'executive': the plans were renamed Basic, Pro
// and Executive on 3 Dec, the stored values and lookup keys kept), and four recurring Prices in pounds, each with its
// lookup key, which is how the server finds it (no price ids to copy anywhere):
//   clarity_individual_month  £19/month     clarity_individual_year  £190/year
//   clarity_executive_month   £49/month     clarity_executive_year   £490/year
// A Product already made is found by its metadata and never renamed here: Tim renames it in Stripe's dashboard.
// Run it twice and nothing changes: a Product is found by its metadata, a Price by its lookup key. A Price whose
// amount isn't Tim's any more is replaced by a new one that takes over the lookup key (Stripe's Prices can't change;
// the old one is archived, and plans already on it keep it until they're switched in Stripe).
//
// Safety: a live key (sk_live_…) is refused unless --live is given, and --live with a test key is refused too, so a
// key and the step it's meant for always agree. Without --apply nothing is written. It never prints the key, and
// prints only what it found or made (names, amounts, lookup keys and Stripe's ids).
import { PLANS, lookupKey } from '../src/lib/levels.js';

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const LIVE = args.has('--live');
const key = String(process.env.STRIPE_SECRET_KEY || '').trim();
const mode = /^sk_test_[A-Za-z0-9]{10,}$/.test(key) ? 'test' : /^sk_live_[A-Za-z0-9]{10,}$/.test(key) ? 'live' : null;

/** Whether this key may be used for the step asked: { ok, why }. Pure, for the tests. */
export function keyFits({ mode: m, live }) {
  if (!m) return { ok: false, why: 'Set STRIPE_SECRET_KEY to a Stripe secret key (sk_test_… for test mode).' };
  if (m === 'live' && !live) return { ok: false, why: 'That’s a live key. The live step is run only at go-live, with --live (GO-LIVE-RUN-SHEET.md, step 25a).' };
  if (m === 'test' && live) return { ok: false, why: '--live was given with a test key. Use the live key for the live step, or leave out --live.' };
  return { ok: true, why: '' };
}

/** The four prices to have, from levels.js. Pure, for the tests. */
export function wanted() {
  return PLANS.filter((p) => p.month).flatMap((p) => ['month', 'year'].map((interval) => ({
    level: p.level, product: `The Clarity Portal, ${p.name}`, interval, lookup_key: lookupKey(p.level, interval),
    unit_amount: interval === 'year' ? p.year : p.month, nickname: `${p.name}, ${interval === 'year' ? 'yearly' : 'monthly'}`,
  })));
}

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v == null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? form(x, `${name}[${i}]`, out) : out.append(`${name}[${i}]`, String(x))));
    else if (typeof v === 'object') form(v, name, out);
    else out.append(name, String(v));
  }
  return out;
}

async function stripe(method, path, body) {
  const r = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: body ? form(body).toString() : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Stripe said: ${j?.error?.message || r.status}`);
  return j;
}

async function main() {
  const fits = keyFits({ mode, live: LIVE });
  if (!fits.ok) { console.error(fits.why); process.exit(2); }
  console.log(`Stripe ${mode} mode, ${APPLY ? 'making what’s missing' : 'a dry run (add --apply to make what’s missing)'}.`);
  const products = (await stripe('GET', '/products?limit=100&active=true')).data || [];
  const made = {};
  for (const w of wanted()) {
    let product = made[w.level] || products.find((p) => p.metadata?.level === w.level && p.metadata?.clarity_plan === 'true');
    if (!product) {
      console.log(`Product "${w.product}": ${APPLY ? 'making it' : 'would make it'}.`);
      product = APPLY ? await stripe('POST', '/products', { name: w.product, metadata: { level: w.level, clarity_plan: 'true' } }) : { id: '(new)' };
    }
    made[w.level] = product;
    const found = ((await stripe('GET', `/prices?active=true&limit=1&lookup_keys%5B%5D=${w.lookup_key}`)).data || [])[0];
    const right = found && found.unit_amount === w.unit_amount && found.currency === 'gbp' && found.recurring?.interval === w.interval;
    if (right) { console.log(`${w.lookup_key}: £${w.unit_amount / 100} a ${w.interval}, already there (${found.id}).`); continue; }
    console.log(`${w.lookup_key}: £${w.unit_amount / 100} a ${w.interval}, ${found ? 'replacing the old amount' : 'new'}${APPLY ? '' : ' (dry run)'}.`);
    if (!APPLY) continue;
    const price = await stripe('POST', '/prices', {
      product: product.id, currency: 'gbp', unit_amount: w.unit_amount, recurring: { interval: w.interval }, nickname: w.nickname,
      lookup_key: w.lookup_key, transfer_lookup_key: true, metadata: { level: w.level }, tax_behavior: 'inclusive',
    });
    if (found) await stripe('POST', `/prices/${found.id}`, { active: false });
    console.log(`  made ${price.id}.`);
  }
  console.log('Done. Next: the customer portal (GO-LIVE-RUN-SHEET.md, step 25a), with these four prices as the plans people can switch between.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(String(e.message || e).replace(/sk_(test|live)_[A-Za-z0-9]+/g, 'sk_…')); process.exit(1); });
}

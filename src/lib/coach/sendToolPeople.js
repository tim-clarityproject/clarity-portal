// Who a tool can be sent to (CM; NEXT.md 7 Dec 20:30): a person picked, never an email typed. The coach's clients, the
// owner's open leads and the contacts a search found, matched by name, organisation or email as the coach types, each
// named with what they are to the coach. Pure, so the panel and the tests give the same answers.

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const lower = (v) => clean(v).toLowerCase();

/** A person's first name, for "Email it to Sam" (the whole name when it has one word; '' when none). */
export const personFirst = (name) => clean(name).split(' ')[0] || '';

/** What a person is to the coach, in the picker's small line. */
export const KIND_WORDS = Object.freeze({ client: 'Client', lead: 'Lead', contact: 'Contact' });

/** One person in the picker's shape. */
export const asPerson = (kind, row) => ({
  key: `${kind}:${row.id}`, kind, id: row.id, name: clean(row.name), email: clean(row.email).toLowerCase() || null,
  organisation: clean(row.organisation) || null, kindWord: KIND_WORDS[kind],
});

/** The most people the picker lists at once (the rest are found by typing). */
export const PICK_MAX = 8;

/**
 * The people to pick from: clients (not merged, current before past), open leads (not merged, won or gone cold) and
 * contacts (not merged), narrowed by what was typed (name, organisation or email), at most PICK_MAX, with `keep` (the
 * one already picked) always listed first. `byKey` finds any of them by key.
 * @param {{ clients?: object[], leads?: object[], contacts?: object[], find?: string, keep?: object|null }} o
 */
export function peopleToPick({ clients = [], leads = [], contacts = [], find = '', keep = null } = {}) {
  const q = lower(find);
  const hit = (p) => !q || lower(p.name).includes(q) || lower(p.organisation).includes(q) || lower(p.email).includes(q);
  const all = [
    ...clients.filter((c) => c && !c.merged_into).sort((a, b) => (a.status === 'past') - (b.status === 'past') || clean(a.name).localeCompare(clean(b.name))).map((c) => asPerson('client', c)),
    ...leads.filter((l) => l && !l.merged_into && !l.won_at && !l.won_profile_id && !l.cold_at).sort((a, b) => clean(a.name).localeCompare(clean(b.name))).map((l) => asPerson('lead', l)),
    ...contacts.filter((n) => n && !n.merged_into).map((n) => asPerson('contact', n)),
  ].filter((p) => p.name);
  const byKey = new Map(all.map((p) => [p.key, p]));
  if (keep?.key) byKey.set(keep.key, keep);
  // Once someone is picked and nothing new is typed, the list is just them, so the next question comes straight up.
  if (keep?.key && !q) return { list: [keep], byKey };
  const found = all.filter(hit).filter((p) => p.key !== keep?.key);
  const list = [...(keep?.key ? [keep] : []), ...found].slice(0, PICK_MAX);
  return { list, byKey };
}

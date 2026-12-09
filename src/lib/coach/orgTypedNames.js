// Typed "Organisation" names (cycle 8, coachb; NEXT.md 8 Dec 14:22 §3: "the field becomes a pick from Contacts'
// organisations, with "Add ‘…’" in the picker. Existing typed names are offered as matches once, never made into records
// silently"). Contacts and leads typed an organisation's name before organisations were records (052's `organisation`
// text beside `organisation_id`). The pick (OrganisationPick) finds the records first; then each name typed before that
// matches and isn't a record yet, offered once however many contacts or leads typed it ("Add ‘Harbour Rowing’", with how
// many typed it), so the coach makes the record by picking it; nothing is ever made by itself.

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

/**
 * The organisation names typed on rows with no organisation record, once each (any spacing or case), with how many rows
 * typed it, leaving out any that is already a record's name. Most used first, then A to Z.
 * @param {object[]} rows contacts (network_people) and leads (coach_leads): `organisation`, `organisation_id`
 * @param {object[]} organisations the records
 * @returns {{ name: string, count: number }[]}
 */
export function typedOrgNames(rows = [], organisations = []) {
  const records = new Set((organisations || []).filter((o) => o && o.name).map((o) => clean(o.name).toLowerCase()));
  const byKey = new Map();
  for (const r of rows || []) {
    if (!r || r.organisation_id) continue;
    const name = clean(r.organisation);
    if (!name) continue;
    const key = name.toLowerCase();
    if (records.has(key)) continue;
    const was = byKey.get(key);
    byKey.set(key, { name: was?.name || name, count: (was?.count || 0) + 1 });
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The typed names that match what's being typed (all of them, most used first, while nothing is typed). */
export function typedMatches(names = [], query = '', limit = 3) {
  const q = clean(query).toLowerCase();
  return (names || []).filter((n) => !q || n.name.toLowerCase().includes(q)).slice(0, limit);
}

/** A typed name's row in the pick: "Add ‘Harbour Rowing’", with who typed it. */
// No count: a searched table only knows the rows it shows, so a number could be wrong.
export const typedAddWords = (n) => ({ label: `Add ‘${n.name}’`, sub: 'Typed before, not an organisation yet' });

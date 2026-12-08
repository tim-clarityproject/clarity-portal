// Add members to a group (B115, cycle 7; HubSpot adds several records from a searchable list with tick boxes): the
// panel opens on the coach's clients, narrowed as letters are typed, several picked at once, and "Someone new" as the
// last row for a person who isn't a client. One press of the panel's button adds them all.

import { clean, isEmail } from './model.js';
import { narrowOptions } from '../../components/design/narrowOptions.js';

export const NEW_MEMBER = '__someone_new__';

export const MEMBER_WORDS = Object.freeze({
  who: 'Who joins the group?',
  search: 'Search your clients',
  searchHint: 'Type a name',
  someoneNew: 'Someone new, who isn’t a client',
  noMatch: (typed) => `None of your clients matches “${String(typed || '').trim()}”.`,
  button: (n) => (n > 1 ? `Add ${n} members` : 'Add member'),
  pick: 'Choose a client or Someone new to carry on.',
  name: 'Type their name to carry on.',
  email: 'That email doesn’t look right. Check it and try again.',
  already: (name) => `${name} is already in this group.`,
});

/**
 * The rows the panel shows: the clients not yet in the group, A to Z, narrowed by what's typed (accents and case
 * forgiven), every ticked client kept in view, then "Someone new" last.
 * @param {{ id: string, name: string }[]} free clients who can join
 */
export function memberChoices(free, typed, picked = []) {
  const all = [...(free || [])].sort((a, b) => String(a.name).localeCompare(String(b.name))).map((p) => ({ value: p.id, label: p.name }));
  const hits = new Set(narrowOptions(all, typed).map((o) => o.value));
  const shown = all.filter((o) => hits.has(o.value) || picked.includes(o.value));
  return [...shown, { value: NEW_MEMBER, label: MEMBER_WORDS.someoneNew }];
}

/**
 * The members one press adds, or the first problem: each ticked client (counting as `counts` says) and, with
 * "Someone new" ticked, the person typed in (counting against the group's engagement; they have no engagement).
 * @returns {{ rows: object[], problem: string | null }}
 */
export function membersToAdd({ picked = [], name, email, counts = 'group', clients = [], members = [], groupId, newId }) {
  const rows = [];
  const fail = (problem) => ({ rows: [], problem });
  const chosen = picked.filter((v) => v !== NEW_MEMBER).map((id) => clients.find((c) => c.id === id)).filter(Boolean);
  if (!chosen.length && !picked.includes(NEW_MEMBER)) return fail(MEMBER_WORDS.pick);
  for (const client of chosen) {
    if (members.some((m) => m.profile_id === client.id)) return fail(MEMBER_WORDS.already(client.name));
    rows.push({ id: newId(), group_id: groupId, profile_id: client.id, name: String(client.name).slice(0, 120), email: client.email || null, counts_against: counts === 'own' ? 'own' : 'group' });
  }
  if (picked.includes(NEW_MEMBER)) {
    const who = clean(name);
    const mail = clean(email).toLowerCase() || null;
    if (!who) return fail(MEMBER_WORDS.name);
    if (mail && !isEmail(mail)) return fail(MEMBER_WORDS.email);
    if (mail && members.some((m) => m.email === mail)) return fail(MEMBER_WORDS.already(who));
    rows.push({ id: newId(), group_id: groupId, profile_id: null, name: who.slice(0, 120), email: mail, counts_against: 'group' });
  }
  return { rows, problem: null };
}

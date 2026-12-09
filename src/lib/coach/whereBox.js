// The one-box "Where?" (NEXT.md 9 Dec 18:22, booking scenarios 0002, 0014, 0022 and 0029; Google Calendar's Location):
// one box that offers the places a coach already has as they type: Zoom (a video call), by phone (they call you, or you
// call them on the number known), and every place used before (the coach's rooms among them), the latest first. Nothing
// that can be picked is typed: a typed place that matches nothing is kept as typed, as Google keeps a Location, and a
// typed phone number is a phone call to that number. Pure, so it is tested alone (tests/performance/where-box.test.mjs);
// drawn by WhereBox (src/components/design/WhereBox.jsx) in Book a call and the calendar's Add and Edit.
//
// A choice is { where: 'zoom' | 'phone' | 'in_person' | null, location: string | null, whoCalls: 'coach' | 'client' }.

export const WHERE_LABEL = 'Where?';
export const WHERE_PLACEHOLDER = 'Zoom, phone or a place';
export const NOWHERE = 'Nowhere set';
const MAX_PLACES = 8;

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const isLink = (v) => /^https?:\/\//i.test(clean(v));
/** A typed phone number: digits with spaces, brackets, dashes and an optional +, 7 digits or more. */
export const looksLikePhone = (v) => /^\+?[\d\s().-]+$/.test(clean(v)) && clean(v).replace(/\D/g, '').length >= 7;

/**
 * The places used before, the latest set first, each once (whatever its case): in-person sessions' places, the
 * engagements' in-person places and the calendar's own events' locations (never a journey's route). Links, phone numbers,
 * "Zoom" and the bare "In person" are left out.
 */
export function placesUsedBefore({ sessions = [], engagements = [], items = [] } = {}) {
  const seen = new Map();
  const add = (place, at) => {
    const p = clean(place);
    if (!p || isLink(p) || looksLikePhone(p) || /^(in person|zoom|phone|by phone)$/i.test(p) || p.length > 200) return;
    const k = p.toLowerCase();
    const t = String(at || '');
    if (!seen.has(k) || seen.get(k).at < t) seen.set(k, { place: p, at: t });
  };
  // "Latest" is when it was set (created_at), so a place just used comes first, whatever day its session is on.
  for (const s of sessions || []) add(s?.place, s?.created_at || s?.starts_at);
  for (const e of engagements || []) if ((e?.place_kind || '') === 'in_person') add(e?.place, e?.created_at);
  // A journey's "from and to" is never a place to meet (travel items keep their route as their location).
  for (const i of items || []) if (!i?.meeting_link && !['travel', 'held', 'life'].includes(i?.kind)) add(i?.location, i?.created_at || i?.starts_at);
  return [...seen.values()].sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.place).slice(0, MAX_PLACES);
}

/** The words the box shows for a choice. */
export function whereWords(c) {
  if (!c || !c.where) return '';
  if (c.where === 'zoom') return 'Zoom';
  if (c.where === 'phone') {
    if (c.whoCalls === 'client') return 'By phone, they call you';
    return clean(c.location) ? `By phone, you call them on ${clean(c.location)}` : 'By phone, you call them';
  }
  return clean(c.location) || 'In person';
}

/**
 * The box's suggestions for what's typed: { key, label, detail, choice }. Empty, it lists everything the coach has
 * (Zoom, both phone calls, the places used before); typed, the ones whose words hold it, then the typed words themselves
 * as a new place (or, for a number, a call to it) when nothing matches exactly.
 * @param {string} query
 * @param {{ places?: string[], theirPhone?: string, coachMobile?: string, allowNone?: boolean }} known
 */
export function whereSuggestions(query, { places = [], theirPhone = '', coachMobile = '', allowNone = false } = {}) {
  const q = clean(query).toLowerCase();
  const phoneIn = clean(theirPhone);
  const mine = clean(coachMobile);
  const all = [
    { key: 'zoom', label: 'Zoom', detail: 'Video call', words: 'zoom video call online link', choice: { where: 'zoom', location: null, whoCalls: 'coach' } },
    { key: 'phone-coach', label: 'By phone', detail: phoneIn ? `You call them on ${phoneIn}` : 'You call them', words: `phone call ring mobile you call them ${phoneIn}`, choice: { where: 'phone', location: phoneIn || null, whoCalls: 'coach' } },
    { key: 'phone-client', label: 'By phone', detail: mine ? `They call you on ${mine}` : 'They call you', words: `phone call ring mobile they call you ${mine}`, choice: { where: 'phone', location: mine || null, whoCalls: 'client' } },
    ...places.map((p, i) => ({ key: `place-${i}`, label: p, detail: 'In person', words: `${p} in person`, choice: { where: 'in_person', location: p, whoCalls: 'coach' } })),
    ...(allowNone ? [{ key: 'none', label: NOWHERE, detail: '', words: 'nowhere none no place', choice: { where: null, location: null, whoCalls: 'coach' } }] : []),
  ];
  if (!q) return all;
  const parts = q.split(' ').filter(Boolean);
  const found = all.filter((o) => parts.every((p) => `${o.label} ${o.detail} ${o.words}`.toLowerCase().includes(p)));
  const typed = typedChoice(query);
  const exact = found.some((o) => o.label.toLowerCase() === q || (typed?.where === 'phone' && clean(o.choice.location).replace(/\D/g, '') === clean(query).replace(/\D/g, '')));
  if (typed && !exact) found.push({ key: 'typed', label: typed.where === 'phone' ? 'By phone' : clean(query), detail: typed.where === 'phone' ? `You call them on ${clean(query)}` : 'In person, a new place', words: '', choice: typed });
  return found;
}

/**
 * What typed words mean when nothing is picked (the box left with them, as Google keeps a Location): "zoom" is Zoom, a
 * number is a call to it, anything else a place; empty is nothing.
 */
export function typedChoice(text) {
  const t = clean(text);
  if (!t) return null;
  if (/^zoom$/i.test(t) || /^video( call)?$/i.test(t)) return { where: 'zoom', location: null, whoCalls: 'coach' };
  if (looksLikePhone(t)) return { where: 'phone', location: t, whoCalls: 'coach' };
  return { where: 'in_person', location: t.slice(0, 200), whoCalls: 'coach' };
}

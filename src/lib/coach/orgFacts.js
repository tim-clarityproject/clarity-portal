// B176 (sweep slice 3): an organisation's page shows each fact once and never loses one it has (HubSpot's company
// record: one Deals list, properties shown once, inherited from what the form knew).

/** The person to offer as the billing contact when none is added: Who's who's Invoices contact, else its Buyer. */
export function billingOffer(org, contacts = []) {
  if (!org || String(org.billing_contact || '').trim()) return null;
  const here = (contacts || []).filter((c) => c && c.organisation_id === org.id && String(c.name || '').trim());
  return here.find((c) => (c.roles || []).includes('invoices')) || here.find((c) => (c.roles || []).includes('buyer')) || null;
}

/** The offer's words (NEXT.md 9 Dec 08:22 item 6): standing alone on its row, it says what the name is for. Not a hook, so
 * never named use… (B336: the rules of hooks read OrganisationPage's conditional call as one). */
// B445 (cycle 33; NEXT.md 10 Dec 10:22 answer 7): it says what it does, "Make Owen Pryce the billing contact" (he may be
// the buyer already; the press makes him the billing contact).
export const buyerOfferWords = (name) => `Make ${String(name || '').trim()} the billing contact`;

/** What "Make Owen Pryce the billing contact" saves: the contact's name, and their email as the billing email when none is set. */
export function billingFrom(org, contact) {
  const patch = { billing_contact: String(contact.name).trim().slice(0, 120) };
  if (!org.billing_email && contact.email) patch.billing_email = String(contact.email).trim().toLowerCase();
  return patch;
}

/** The organisation's city: its own, else the place its time zone was picked from ("London, England, UK" → "London"). */
export function cityOf(org) {
  const own = String(org?.city || '').trim();
  if (own) return own;
  const place = String(org?.time_zone_place || '').trim();
  return place ? place.split(',')[0].trim() : '';
}

/** The zone a typed city gives (searchPlaces' hits): the first city that matches, else nothing. */
export function zoneFromCity(hits = []) {
  const city = (hits || []).find((h) => h && h.kind === 'city' && h.zone);
  return city ? { zone: city.zone, place: city.place } : null;
}

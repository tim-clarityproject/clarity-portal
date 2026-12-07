// Setting the scene for the booking, invoicing, to-do and time-zone sets: the client is put in through the stand-in's
// REST as the coach, exactly as Add client saves one (ClientPanels.jsx), with the zone and organisation right, so these
// sets measure their own job and nothing of Add client's. Not counted as steps (the Add client set counts those).
import { randomUUID } from 'node:crypto';

const coachRows = new Map();
async function coachOf(rest, userId) {
  if (!coachRows.has(userId)) coachRows.set(userId, (await rest.get(`coaches?user_id=eq.${userId}&select=id,user_id`))[0]);
  return coachRows.get(userId);
}
const orgIds = new Map();
async function organisationId(rest, userId, name, api) {
  const k = `${api}|${name}`;
  if (orgIds.has(k)) return orgIds.get(k);
  const found = await rest.get(`organisations?name=eq.${encodeURIComponent(name)}&select=id`);
  const id = found[0]?.id || (await rest.post('organisations', { id: randomUUID(), name, created_by: userId }))[0].id;
  orgIds.set(k, id);
  return id;
}

export default async function client({ s, rest, coachId, state, api }) {
  const f = s.facts;
  const coach = await coachOf(rest, coachId);
  state.coach = coach;
  const org = f.organisation ? await organisationId(rest, coachId, f.organisation, api) : null;
  const id = randomUUID();
  const [row] = await rest.post('client_profiles', {
    id, coach_id: coach.id, user_id: null, name: f.person.name, email: f.person.email, organisation_id: org, time_zone: f.place.zone,
    frequent_traveller: Boolean(f.place.away), referred_by: null, status: 'active', getting_started: {}, created_by: coachId,
  });
  state.clientId = row.id;
  state.profile = row;
  state.organisationId = org;
}
export { coachOf, organisationId };

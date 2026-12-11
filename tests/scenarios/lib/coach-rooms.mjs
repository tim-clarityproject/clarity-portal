// B530 (cycle 39; NEXT.md 11 Dec 01:22 and 03:22 answer 8): each scenario worker gets a coach of its own, so no two
// workers share a calendar, a day's call limit or a Needs you. Before cycle 39 every worker signed in as the stand-in's
// one coach, Alex Morgan, so a 120-minute "next day" booking could find Thu 10 Dec filled by other workers' sessions
// (booking-0163, 0171 and 0184 unverified in cycle 38's full set, each passing alone on the same seed), and a drag or a
// credit note's email could meet another worker's (addClient-0069, invoicing-0025).
//
// A room is a copy of Alex's set-up, nothing of his practice: an owner coach (as Alex is, so Finances, agreements and
// invoicing answer as they do for him), named Alex Morgan as he is (the typed signature, the Zoom meeting's name and
// the emails' sender stay the same words), signed in at aal2 like him, with his settings, call types, time away,
// adopted signature, finance settings, lead stages, to-do lists and his open leads (the to-do set's "#a lead"). His
// pricing packages and wording standards are the practice's, read by every owner (practice_owner_ids), so they aren't
// copied. Each room's coach row is made after Alex's, so "the owner" a page or the server picks by age is still him.
// Made on the stand-in itself (its /__exec, 127.0.0.1 only), once per stand-in and room; running it again adds nothing.

/** The email of room n (1 onwards). */
export const roomEmail = (n) => `scen-coach-${n}@example.com`;

const ALEX_USER = "md5('standing-coach-owner')::uuid";
const ALEX_COACH = "(select id from public.coaches where user_id = md5('standing-coach-owner')::uuid)";

/** The SQL that makes room n: safe to run twice. */
export function roomSql(n) {
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`room ${n}: 1 to 99`);
  const u = `md5('scen-coach-room-${n}')::uuid`;
  const c = `md5('scen-coachrow-room-${n}')::uuid`;
  const email = roomEmail(n);
  // (A booking page's address, page_key, is the practice's one: a room's own takes the room's number.)
  // A row of Alex's copied with a new id (one made from the old id and the room, so a rerun meets it) and this coach.
  const copy = (table, extra = '') => `
insert into public.${table}
select (jsonb_populate_record(null::public.${table}, to_jsonb(t) || jsonb_build_object('id', md5(t.id::text || '-room-${n}')::uuid, 'coach_id', ${c}${extra}))).*
  from public.${table} t where t.coach_id = ${ALEX_COACH}
on conflict do nothing;`;
  return `
set session_replication_role = replica;
insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select ${u}, '${email}', 'authenticated', 'authenticated', u.email_confirmed_at, u.created_at, now(), u.raw_app_meta_data, '{}'
  from auth.users u where u.id = ${ALEX_USER}
on conflict (id) do nothing;
insert into public.profiles (id, first_name, last_name, email, terms_accepted, created_at, updated_at)
select ${u}, p.first_name, p.last_name, '${email}', p.terms_accepted, p.created_at, now() from public.profiles p where p.id = ${ALEX_USER}
on conflict (id) do nothing;
insert into public.person_settings
select (jsonb_populate_record(null::public.person_settings, to_jsonb(t) || jsonb_build_object('user_id', ${u}))).*
  from public.person_settings t where t.user_id = ${ALEX_USER}
on conflict do nothing;
insert into public.coaches
select (jsonb_populate_record(null::public.coaches, to_jsonb(t) || jsonb_build_object('id', ${c}, 'user_id', ${u}, 'created_at', t.created_at + interval '${n} minutes'))).*
  from public.coaches t where t.user_id = ${ALEX_USER}
on conflict do nothing;
insert into public.coach_authenticators
select (jsonb_populate_record(null::public.coach_authenticators, to_jsonb(t) || jsonb_build_object('user_id', ${u}, 'factor_id', md5('scen-factor-room-${n}')::uuid))).*
  from public.coach_authenticators t where t.user_id = ${ALEX_USER}
on conflict do nothing;
insert into public.coach_recovery_codes
select (jsonb_populate_record(null::public.coach_recovery_codes, to_jsonb(t) || jsonb_build_object('id', md5(t.id::text || '-room-${n}')::uuid, 'user_id', ${u}, 'set_id', md5(t.set_id::text || '-room-${n}')::uuid))).*
  from public.coach_recovery_codes t where t.user_id = ${ALEX_USER}
on conflict do nothing;
insert into public.signatures
select (jsonb_populate_record(null::public.signatures, to_jsonb(t) || jsonb_build_object('id', md5(t.id::text || '-room-${n}')::uuid, 'user_id', ${u}))).*
  from public.signatures t where t.user_id = ${ALEX_USER}
on conflict do nothing;
insert into public.coach_settings
select (jsonb_populate_record(null::public.coach_settings, to_jsonb(t) || jsonb_build_object('coach_id', ${c}))).*
  from public.coach_settings t where t.coach_id = ${ALEX_COACH}
on conflict do nothing;
${copy('coach_call_types', `, 'page_key', case when t.page_key is null then null else md5(t.page_key::text || '-room-${n}')::uuid end`)}
${copy('coach_away')}
${copy('finance_settings')}
${copy('coach_lead_stages')}
${copy('coach_todo_lists')}
insert into public.coach_leads
select (jsonb_populate_record(null::public.coach_leads, to_jsonb(t) || jsonb_build_object('id', md5(t.id::text || '-room-${n}')::uuid, 'coach_id', ${c},
         'stage_id', case when t.stage_id is null then null else md5(t.stage_id::text || '-room-${n}')::uuid end,
         'booking_id', null, 'network_person_id', null, 'won_profile_id', null, 'quote_profile_id', null, 'referred_by_person', null))).*
  from public.coach_leads t where t.coach_id = ${ALEX_COACH} and t.won_at is null and t.merged_into is null
on conflict do nothing;
set session_replication_role = origin;`;
}

/** Makes room n on a stand-in (its /__exec), and answers its email. */
export async function makeRoom(api, n) {
  const r = await fetch(`${api}/__exec`, { method: 'POST', body: roomSql(n) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`coach room ${n} on ${api}: ${j.error || r.status}`);
  return roomEmail(n);
}

// The test people's accounts on the LOCAL stand-in only (tests/scale/stack.mjs): one fresh account per run, so every
// run starts from an empty plan, as a new person would. Invented people, example.com addresses. Never hosted.
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PEOPLE_DIR = join(HERE, '..', 'people');

export function loadPeople() {
  return readdirSync(PEOPLE_DIR).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(readFileSync(join(PEOPLE_DIR, f), 'utf8')));
}

export function standIn(api) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(api)) throw new Error('The local stand-in only.');
  const exec = async (sql) => {
    const r = await fetch(`${api}/__exec`, { method: 'POST', body: sql });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(`stand-in refused: ${String(j.error || r.status).slice(0, 300)}`);
    return j;
  };
  const sql = async (q) => {
    const r = await fetch(`${api}/__sql`, { method: 'POST', body: q });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(`stand-in refused: ${String(j.error || r.status).slice(0, 300)}`);
    return j;
  };
  const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
  /** A fresh account for one run of one person: its own email, so nothing from an earlier run is there. */
  async function makeAccount(p, run) {
    const email = p.email.replace('@', `-r${run}-${Date.now().toString(36)}@`);
    const [first, ...rest] = p.name.split(' ');
    const id = `md5(${q(email)})::uuid`;
    await exec(`
      insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
        values (${id}, ${q(email)}, 'authenticated', 'authenticated', now() - interval '1 day', now() - interval '1 day', now(), '{"provider":"email"}', '{}');
      insert into public.profiles (id, first_name, last_name, email, terms_accepted, created_at, updated_at, organisation)
        values (${id}, ${q(first)}, ${q(rest.join(' '))}, ${q(email)}, true, now() - interval '1 day', now(), ${q(p.sector)})
        on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name, organisation = excluded.organisation, terms_accepted = true;
      insert into public.person_settings (user_id, time_zone, country, units, terms_version, terms_accepted_at, describes_you)
        values (${id}, ${q(p.timeZone)}, ${q(p.country)}, ${p.country === 'US' ? "'imperial'" : "'metric'"}, '2026-10', now() - interval '1 day', ${q(p.describesYou)})
        on conflict (user_id) do update set time_zone = excluded.time_zone, country = excluded.country, units = excluded.units,
          terms_version = excluded.terms_version, terms_accepted_at = excluded.terms_accepted_at, describes_you = excluded.describes_you;
      insert into public.portal_subscriptions (user_id, level, source, status, first_invested_at, current_period_end)
        values (${id}, ${q(p.plan || 'individual')}, 'self', 'active', now() - interval '1 day', now() + interval '29 days');
    `);
    return email;
  }
  async function session(email) {
    const r = await fetch(`${api}/__session?email=${encodeURIComponent(email)}`);
    if (!r.ok) throw new Error('no session');
    return r.json();
  }
  return { exec, sql, makeAccount, session };
}

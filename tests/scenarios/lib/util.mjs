// Small helpers shared by the drivers: the stand-in's REST as the signed-in coach, time in a zone, and steady clicks.

/** The stand-in's REST, as the person whose session this is. Never a hosted project (run.mjs refuses one). */
export function restAs(api, session) {
  const head = () => ({ apikey: session.anon, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' });
  return {
    async get(path) { const r = await fetch(`${api}/rest/v1/${path}`, { headers: head() }); if (!r.ok) throw new Error(`GET ${path.split('?')[0]}: ${r.status}`); return r.json(); },
    async post(table, body) { const r = await fetch(`${api}/rest/v1/${table}`, { method: 'POST', headers: head(), body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); },
    async patch(path, body) { const r = await fetch(`${api}/rest/v1/${path}`, { method: 'PATCH', headers: head(), body: JSON.stringify(body) }); if (!r.ok) throw new Error(`PATCH ${path.split('?')[0]}: ${r.status}`); return r.json(); },
    async del(path) { const r = await fetch(`${api}/rest/v1/${path}`, { method: 'DELETE', headers: head() }); if (!r.ok) throw new Error(`DELETE ${path.split('?')[0]}: ${r.status}`); return r.ok; },
  };
}

/** The wall clock of an instant in a zone: { date: 'YYYY-MM-DD', time: 'HH:MM', hour, minute }. */
export function wallIn(instant, zone) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** The instant a wall clock (date 'YYYY-MM-DD', time 'HH:MM') happens in a zone. */
export function instantIn(date, time, zone) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  let guess = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 3; i += 1) {
    const w = wallIn(new Date(guess), zone);
    const [wy, wmo, wd] = w.date.split('-').map(Number);
    const diff = Date.UTC(wy, wmo - 1, wd, w.hour, w.minute) - Date.UTC(y, mo - 1, d, h, mi);
    if (!diff) break;
    guess -= diff;
  }
  return new Date(guess);
}

export const addDaysKey = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
export const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Tue 8 Dec, 09:00" style words for an instant in a zone, as the portal writes them (the day and the 24-hour time). */
export function dayTimeWords(instant, zone) {
  const w = wallIn(instant, zone);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(instant).replace(',', '');
  return { day, time: w.time };
}

/** Waits for a condition on the page's side, quietly: true when it held within the time. */
export async function until(fn, ms = 8000, every = 150) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch { /* not yet */ } await sleep(every); }
  return false;
}

import { useCallback, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { isLive } from '../coaching/clientAsk';
import { apiFetch } from '../readShare';
import { saveFile } from './save.js';

// The one flow behind "Download my data" (My Account) and a coach's Export for one client (the Friday pack 2, part
// 3). The ZIP is made on this device. Ready within a minute, it's saved there and then. Past a minute the page says
// so and carries on; once it's made, it's kept for its one-click link (083) and the link is emailed (/api/data-export).
// If the email can't go, the person can still save it straight away.
//
// state: 'idle' | 'making' | 'slow' | 'saved' | 'savedPartly' (some parts couldn't be read) | 'emailed' | 'ready'
//        (made, not emailed: Save it now) | 'unkept' (too large to keep for a link: Save it now) | 'problem'

export const READY_WITHIN_MS = 60000;

// Off the live site a test can shorten the minute (never on the live site).
const waitMs = () => {
  if (isLive()) return READY_WITHIN_MS;
  try {
    const n = Number(globalThis.sessionStorage?.getItem('clarity-test-export-wait'));
    return Number.isFinite(n) && n > 0 ? n : READY_WITHIN_MS;
  } catch { return READY_WITHIN_MS; }
};

const hexOf = (bytes) => {
  let s = '\\x';
  for (let i = 0; i < bytes.length; i += 1) s += bytes[i].toString(16).padStart(2, '0');
  return s;
};

/** The most the database keeps for a link (083): a larger ZIP is only ever saved straight away. */
export const KEEP_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Keeps the ZIP (083) and asks the server to email its link: 'emailed', 'unkept' (too large, or no room: Save it now)
 * or 'unsent' (kept, but the email didn't go).
 */
async function keepAndEmail(zip, profileId) {
  if (zip.bytes.length > KEEP_MAX_BYTES) return 'unkept';
  const kept = await supabase.rpc('data_export_keep', { p_zip: hexOf(zip.bytes), p_file_name: zip.fileName, p_profile: profileId || null });
  if (kept.error) return kept.error.code === '54000' || kept.error.code === '22023' ? 'unkept' : 'unsent';
  if (!kept.data) return 'unsent';
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) return 'unsent';
  try {
    const r = await apiFetch('/api/data-export', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ id: kept.data }) });
    const body = await r.json().catch(() => null);
    return r.ok && body?.sent ? 'emailed' : 'unsent';
  } catch { return 'unsent'; }
}

/**
 * @param {() => Promise<{ bytes: Uint8Array, fileName: string }>} make  makes the ZIP
 * @param {{ profileId?: string|null }} [o]  a coach's export of one client
 */
export function useDataExport(make, { profileId = null } = {}) {
  const [state, setState] = useState('idle');
  const zipRef = useRef(null);
  const running = useRef(false);

  const start = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    zipRef.current = null;
    setState('making');
    let slow = false;
    const timer = setTimeout(() => { slow = true; setState('slow'); }, waitMs());
    try {
      const zip = await make();
      clearTimeout(timer);
      zipRef.current = zip;
      if (!slow) {
        saveFile(zip.bytes, zip.fileName, 'application/zip');
        // Anything that couldn't be read is named in the read me, and the page says so too (the UI tester).
        setState(zip.skipped ? 'savedPartly' : 'saved');
        return;
      }
      const how = await keepAndEmail(zip, profileId);
      setState(how === 'emailed' ? 'emailed' : how === 'unkept' ? 'unkept' : 'ready');
    } catch {
      clearTimeout(timer);
      setState('problem');
    } finally {
      running.current = false;
    }
  }, [make, profileId]);

  const saveNow = useCallback(() => {
    const zip = zipRef.current;
    if (!zip) return;
    saveFile(zip.bytes, zip.fileName, 'application/zip');
    setState(zip.skipped ? 'savedPartly' : 'saved');
  }, []);

  return { state, start, saveNow, busy: state === 'making' || state === 'slow' };
}

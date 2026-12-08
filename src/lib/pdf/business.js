// The business's facts for a PDF made in the browser (the 25 Nov PDFs' footer: the company's name and number and its
// website): business_facts() (068), which gives anyone signed in those four facts and never the bank details. Asked
// once a visit; offline, signed out (never asked then: B137) or before 068 has run, null, and the footer shows the company's name alone. It
// never holds a PDF up for more than a moment.
import { supabase } from '../supabase';

// B137 (NEXT.md 8 Dec 11:22): never asked while signed out (a guest's PDF): business_facts answers only someone signed in,
// so asking would be a refused request in the guest's console and app_errors. The guest's PDF takes the public footer's
// facts instead (businessOf's defaults: The Clarity Project LTD and its website, theme.js), as it always printed.
const signedIn = async () => {
  try { const { data } = await supabase.auth.getSession(); return Boolean(data?.session?.access_token); } catch { return false; }
};

let kept = null;
export function businessFacts({ wait = 1500 } = {}) {
  if (!kept) {
    kept = Promise.race([
      signedIn().then((yes) => (!yes ? null : supabase.rpc('business_facts').then(({ data, error }) => (error || !data || typeof data !== 'object' ? null : data)))),
      new Promise((resolve) => { setTimeout(() => resolve(null), wait); }),
    ]).catch(() => null).then((facts) => {
      if (!facts) kept = null; // asked again next time
      return facts;
    });
  }
  return kept;
}

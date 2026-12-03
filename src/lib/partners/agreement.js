// The Health Check partner agreement (Tim, 3 Dec: partner-agreement-signing.md; migration 092): the words, the dates and
// the calls the partner's pages and Tim's partner page share. The text itself is versioned content
// (src/content/partnerAgreement.js); what a partner reads and signs comes from the database (partner_agreement_mine),
// which fills it with the details Tim entered, so the page, the record and the PDF are one text.
import { parseDbTimestamp } from '../dateFormatter.js';
import { wallClock } from '../time/instants.js';
import { zoneLabel } from '../time/zones.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const AGREEMENT_WORDS = {
  title: 'Your partner agreement',
  line: 'Please read it and sign it to start sending Health Checks.',
  newVersionLine: 'There’s a new version of your partner agreement, so please read it and sign it to carry on sending Health Checks.',
  notReady: (owner) => `Your agreement isn’t ready yet, because ${oneLine(owner) || 'we'} ${oneLine(owner) ? 'is' : 'are'} still adding your details.`,
  tick: (party) => `I have read this agreement and agree to it on behalf of ${oneLine(party) || 'the Partner'}`,
  fullName: 'Your full name',
  sign: 'Sign',
  signed: 'Signed',
  needs: { tick: 'Tick the box to carry on.', name: 'Type your full name to carry on.' },
  failed: 'That didn’t sign. Check your connection and try again.',
  settingsTitle: 'Settings',
  settingsLine: 'Here’s your partner agreement, each version you’ve signed.',
  myAgreement: 'My partner agreement',
  notSigned: 'Not signed yet',
  download: 'Download',
};

/** What's missing before Sign can go, as the coaching agreement's Sign step says it (signPress). */
export function partnerSignNeeds({ agreed, name }) {
  if (!agreed) return AGREEMENT_WORDS.needs.tick;
  if (oneLine(name).length < 2) return AGREEMENT_WORDS.needs.name;
  return null;
}

/** "4 Dec 2026, 10:12", in the zone given (the coach portal's shown zone), through the time library. */
export function signedWhen(at, zone) {
  if (!at) return '';
  const w = wallClock(parseDbTimestamp(at), zone);
  return `${w.day} ${MONTHS[w.month - 1]} ${w.year}, ${pad(w.hour)}:${pad(w.minute)}`;
}

/** "4 Dec 2026, 10:12 UK time", for the PDF, which may be read anywhere (as the coaching agreement's PDF). */
export const signedWhenPlace = (at, zone) => (at ? `${signedWhen(at, zone)} ${zoneLabel(zone)}` : '');

/** "3 Dec 2026", the day a version was published (Tim's signature). */
export function publishedDay(at, zone) {
  if (!at) return '';
  const w = wallClock(parseDbTimestamp(at), zone);
  return `${w.day} ${MONTHS[w.month - 1]} ${w.year}`;
}

/** Tim's partner page and the partner list: "Signed 4 Dec 2026, 10:12" for the current version, or "Not signed yet". */
export function partnerSignedLine(state, zone) {
  const latest = (state?.signatures || [])[0];
  if (!state?.signed_current || !latest) return AGREEMENT_WORDS.notSigned;
  return `Signed ${signedWhen(latest.signed_at, zone)}`;
}

/** The refusal words the database gives (092), never its own technical text. */
export function signRefusal(error) {
  const code = error?.code || '';
  const said = String(error?.message || '');
  if (code === '22023' && /tick/i.test(said)) return AGREEMENT_WORDS.needs.tick;
  if (code === '22023') return AGREEMENT_WORDS.needs.name;
  if (code === 'CC409') return said.length < 160 ? said : 'This agreement changed while you were reading it. Read it again, then sign.';
  if (code === '42501') return 'Sign in again to carry on.';
  return AGREEMENT_WORDS.failed;
}

/** The PDF's file name: "Partner agreement, Example Partners Limited, version 1.pdf". */
export const partnerPdfName = (record) => `Partner agreement, ${oneLine(record?.party_name).replace(/[\\/:*?"<>|]/g, ' ') || 'partner'}, version ${record?.version ?? 1}.pdf`;

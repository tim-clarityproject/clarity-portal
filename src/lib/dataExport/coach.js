import { invoiceNumberOf, openRow, readableInvoice, toCsv, fileWord } from './tables.js';
import { ownClock, summaryText } from './collect.js';
import { shownInvoiceNumber } from '../billing/money.js';
import { shownInvoiceLine } from '../billing/invoiceLine.js';

// The coach's Export for one client (the client page's More; the Friday pack 2, part 3): what the coach holds about
// that client, from the coach portal's own copy (every row of it read under the coach rules with the 6-digit code, so
// a coach only ever has their own clients' rows, and an associate only their own), as one ZIP: the client's record,
// engagements, private notes and About them, the sessions with their summaries and actions, the agreements with their
// signed PDFs and the invoices the client settles themselves. When an organisation pays, no money goes in: no
// invoices, and each agreement without its terms, clauses or amounts.

const fundedAgreement = (a, versions) => Boolean(a?.organisation_id) || ['team', 'sponsor'].includes(a?.agreement_kind)
  || versions.some((v) => v.agreement_id === a?.id && (v.funded_by || v.terms?.fundedBy));

// An agreement version with no money in it: who, when and its state only.
const WITHOUT_MONEY = ['id', 'agreement_id', 'version', 'status', 'sent_at', 'coach_signed_at', 'client_signed_at', 'signed_name', 'signed_at', 'fingerprint', 'created_at', 'updated_at'];
const pick = (row, keys) => Object.fromEntries(keys.filter((k) => k in (row || {})).map((k) => [k, row[k]]));

/**
 * @param {{ profile: object, organisation?: string|null, engagements?: object[], packs?: object[], time?: object[],
 *   notes?: object[], about?: object|null, files?: object[], tags?: string[], fields?: object[], sessions?: object[],
 *   actions?: object[], agreements?: object[], versions?: object[], invoices?: object[], coachFirst?: string,
 *   clock?: (v: string) => string, when?: (v: string) => string,
 *   agreementPdf?: (version: object) => Promise<{ bytes: Uint8Array, fileName: string }|null> }} o
 */
export async function collectClient(o) {
  const p = o.profile;
  if (!p?.id) throw new Error('No client.');
  // The coach's own clock (the coach portal's shown zone, handed in), else this device's.
  const clock = o.clock || ownClock;
  const mine = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && r.profile_id === p.id);
  const files = [];
  const all = {};
  const skipped = [];
  const add = (folder, file, rows) => {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    if (!list.length) return;
    files.push({ name: `${folder}/${file}.csv`, body: toCsv(list, { clock }) });
    (all[folder] ||= {})[file] = list.map(openRow);
  };

  add('Client', 'Record', [{ ...p, organisation: o.organisation || null }]);
  const engagements = mine(o.engagements);
  add('Client', 'Engagements', engagements);
  const engIds = new Set(engagements.map((e) => e.id));
  add('Client', 'Packs', (o.packs || []).filter((x) => engIds.has(x.engagement_id)));
  add('Client', 'Time', (o.time || []).filter((x) => engIds.has(x.engagement_id)));
  add('Client', 'Private notes', mine(o.notes));
  if (o.about && o.about.profile_id === p.id) add('Client', 'About them', [o.about]);
  add('Client', 'Files', mine(o.files).map((f) => ({ name: f.name, added_by: f.added_by, added: f.created_at })));
  if (o.tags?.length) add('Client', 'Tags', o.tags.map((name) => ({ name })));
  if (o.fields?.length) add('Client', 'Fields', o.fields);

  const sessions = mine(o.sessions).sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
  add('Coaching', 'Sessions', sessions);
  const ids = new Set(sessions.map((s) => s.id));
  const actions = (o.actions || []).filter((a) => ids.has(a.session_id));
  add('Coaching', 'Session actions', actions);
  const summaries = sessions.filter((s) => String(s.recap || '').trim()).map((s) => ({
    starts_at: s.starts_at, coach_first_name: o.coachFirst || '', recap: s.recap,
    actions: actions.filter((a) => a.session_id === s.id).map((a) => ({ text: a.title })),
  }));
  if (summaries.length) files.push({ name: 'Coaching/Session summaries.txt', body: summaryText(summaries, o.when || undefined) });

  const agreements = mine(o.agreements);
  const versions = (o.versions || []).filter((v) => agreements.some((a) => a.id === v.agreement_id));
  const funded = agreements.some((a) => fundedAgreement(a, versions));
  add('Coaching', 'Agreements', agreements.map((a) => (fundedAgreement(a, versions) ? pick(a, ['id', 'reference', 'status', 'agreement_kind', 'created_at', 'ends_on']) : a)));
  if (versions.length) {
    const shown = versions.map((v) => {
      const a = agreements.find((x) => x.id === v.agreement_id);
      return fundedAgreement(a, versions) ? pick(v, WITHOUT_MONEY) : openRow(v);
    });
    files.push({ name: 'Coaching/Agreement versions.json', body: `${JSON.stringify(shown, null, 2)}\n` });
    (all.Coaching ||= {})['Agreement versions'] = shown;
    for (const v of versions.filter((x) => x.client_signed_at)) {
      try {
        const pdf = o.agreementPdf ? await o.agreementPdf(v) : null;
        if (pdf?.bytes?.length) files.push({ name: `Coaching/Agreements/${fileWord(pdf.fileName, `Agreement version ${v.version || ''}.pdf`)}`, body: pdf.bytes });
      } catch { skipped.push(`Coaching, the signed PDF of agreement version ${v.version || ''}`.trim()); }
    }
  }
  // Only what the client settles themselves, and nothing at all when an organisation pays.
  if (!funded) add('Coaching', 'Invoices', mine(o.invoices).filter((i) => i.settles_to === 'client').map((i) => readableInvoice(i, { number: invoiceNumberOf(shownInvoiceNumber), line: shownInvoiceLine })));

  const pdfs = files.some((f) => f.name.startsWith('Coaching/Agreements/'));
  const coaching = [sessions.length && 'sessions, with their summaries and actions', agreements.length && (pdfs ? 'agreements, with their signed PDFs' : 'agreements'), files.some((f) => f.name === 'Coaching/Invoices.csv') && 'invoices the client settles themselves'].filter(Boolean);
  return { files, all, skipped, funded, who: p.name || 'Client', coaching };
}

// A signed Health Check partner agreement as a document for the shared PDF template (Tim, 3 Dec:
// partner-agreement-signing.md, item 4; migration 092), in the 25 Nov agreement style the coaching agreement's PDF
// uses (docs/agreement.js): light only (PDF rule 1), the parties, the agreement's own sections word for word as signed,
// then the signing record with both sides: the Partner's typed signature, name, role, time, IP address and browser, and
// The Clarity Project's side, signed by publishing the version ("Signed for The Clarity Project LTD by Dr Tim Dutton,
// Director", on the day it was published), and last the SHA-256 of the exact text signed.
//
// Made from the signed record alone (092's partner_agreement_record or partner_agreement_pdf_source), never from the
// current template, so a later version or an edit to the partner's details never changes an earlier PDF. The server
// makes and keeps it when the partner signs (api/_routes/partner-agreement.js); a download made before that (the local
// stand-in has no server) is made here from the same record.
import { agreementBlocks } from '../../../content/partnerAgreement.js';
import { publishedDay, signedWhenPlace } from '../../partners/agreement.js';
import { dayIn } from '../../time/instants.js';
import { parseDbTimestamp } from '../../dateFormatter.js';
import { businessOf } from '../theme.js';

const ZONE = 'Europe/London';
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// 64 hexadecimal characters, in groups of 8 so the line wraps inside its column.
const printWords = (fp) => (fp ? String(fp).match(/.{1,8}/g).join(' ') : '');

/** The agreement's text as the template's sections: each "##" heading a numbered clause, with its paragraphs and lists. */
export function partnerSections(text) {
  const sections = [];
  let current = null;
  const intro = [];
  for (const b of agreementBlocks(text)) {
    if (b.type === 'title') continue;
    if (b.type === 'heading') { current = { title: b.text, blocks: [] }; sections.push(current); continue; }
    const block = b.type === 'list' ? { type: 'list', items: b.items } : { type: 'text', text: b.text };
    (current ? current.blocks : intro).push(block);
  }
  return { intro, sections };
}

/**
 * @param {Object} record a signed record (092: party_name, company_number, registered_address, signer_name,
 *   signer_role, signed_name, signed_at, ip_address, user_agent, text, sha256, version, published_at, signed_for)
 * @param {Object} [options]
 * @param {string} [options.timeZone] the zone its times are read in (the UK's by default, named beside each time)
 * @param {Object} [options.business] the business's own details (068), when the caller has them
 */
export function partnerAgreementPdf(record, { timeZone = ZONE, business = null } = {}) {
  const r = record || {};
  // The company's name and number from Settings, Business (068), never written here; the agreement's own text keeps
  // its words as signed.
  const biz = businessOf(business);
  const zone = timeZone || ZONE;
  const { intro, sections } = partnerSections(r.text || '');
  const party = oneLine(r.party_name);
  const date = dayIn(zone, parseDbTimestamp(r.signed_at || new Date()));
  const title = 'Health Check partner agreement';
  const partner = {
    role: 'The Partner',
    typed: oneLine(r.signed_name),
    imageAlt: `Signature of ${oneLine(r.signed_name)}`,
    rows: [
      ['Name', oneLine(r.signed_name)],
      ['Role', oneLine(r.signer_role)],
      ['For', party],
      ['Date', signedWhenPlace(r.signed_at, zone)],
      ['IP address', oneLine(r.ip_address)],
      ['Browser', oneLine(r.user_agent)],
    ].filter(([, v]) => v),
  };
  const clarity = {
    role: 'The Clarity Project LTD',
    signature: false,
    rows: [
      ['Signed', oneLine(r.signed_for)],
      ['How', 'By publishing this version in the Portal'],
      ['Date', publishedDay(r.published_at, zone)],
    ].filter(([, v]) => v),
  };
  return {
    kind: 'Agreement',
    docName: title,
    running: [title, `version ${r.version ?? 1}`].join(' · '),
    title,
    who: party || null,
    confidential: true,
    business,
    details: [`Between The Clarity Project LTD and ${party || 'the Partner'}`],
    facts: [
      ['Version', String(r.version ?? '')],
      ['Published', publishedDay(r.published_at, zone)],
      ['Signed', signedWhenPlace(r.signed_at, zone)],
    ],
    date,
    subject: `${title}, version ${r.version ?? 1}, ${party}`,
    glance: [],
    sections: [
      { title: 'The parties', look: 'none', blocks: [{ type: 'parties', columns: [
        { label: 'The Clarity Project', name: biz.name, lines: [biz.number ? `Company number ${biz.number}` : ''] },
        { label: 'The Partner', name: party, lines: [r.company_number ? `Company number ${oneLine(r.company_number)}` : '', oneLine(r.registered_address)] },
      ] }] },
      ...(intro.length ? [{ title: 'This agreement', look: 'none', blocks: intro }] : []),
      ...sections.map((c, i) => ({ ...c, look: 'clause', above: i === 0 ? 'Terms' : null, gapMm: i === 0 ? 9 : 4.5 })),
      {
        title: 'Signed',
        look: 'label',
        gapMm: 10,
        blocks: [
          { type: 'signature', parties: [partner, clarity] },
          r.sha256 ? { type: 'text', tone: 'note', gapMm: 5, text: `SHA-256 of the exact text signed: ${printWords(r.sha256)}` } : null,
        ].filter(Boolean),
      },
    ],
  };
}

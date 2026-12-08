// A Health Check partner has just signed their partner agreement (Tim, 3 Dec: partner-agreement-signing.md, item 4;
// migration 092). Served by api/coach.js as /api/partner-agreement.
//
// POST { version }, with the partner's own sign-in (and its 6-digit code) as the Authorization header. The signing itself
// happened in the database, as the partner (092's partner_agreement_sign, which keeps the IP address and browser as the
// database's own gateway saw them); this only finishes it:
//   1. AS THE CALLER, partner_agreement_record(version): the database says the record is theirs and signed;
//   2. with the server's key, the PDF in the 25 Nov agreement style is made from that record and kept, once
//      (partner_agreement_pdf_keep: a second is never stored);
//   3. only on the live site, the signed PDF is emailed to the partner and to the owner, once (partner_agreement_emailed
//      claims it, so two tabs never send twice; a send that didn't go gives the claim back). B136 (NEXT.md 8 Dec 11:22):
//      clause 10's "Each side gets a PDF copy by email" stands, as DocuSign emails the completed document to every party
//      and 3 Dec 14:45 decided "emailed once to both": a signed contract is a record, not an alert, so follow-up 17's
//      "alerts in the portal only" doesn't cover it. The owner's portal note stays too.
// Answers { ok, pdf, emailed }. Signing stands whatever happens here: the first download makes a PDF from the same
// record. Nothing is logged, and nothing technical goes back.
import { asCaller, asServer, businessDetails, callerToken, supabaseKeys } from '../_agreementPdf.js';
import { emailFrom, noteForCoach, sendOutcome, canSend } from '../_coachEmails.js';
import { maySend } from '../_guestEmails.js';
import { partnerAgreementSignedEmail, partnerAgreementSignedForOwnerEmail } from '../../src/lib/email/emails.js';
import { signedWhenPlace } from '../../src/lib/partners/agreement.js';

const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const ZONE = 'Europe/London';

/** The PDF code loads only when a PDF is made. */
const pdfCode = () => Promise.all([import('../../src/lib/pdf/docs/partnerAgreement.js'), import('../_pdfAssets.js')])
  .then(([doc, assets]) => ({ partnerAgreementPdf: doc.partnerAgreementPdf, makeServerPdf: assets.makeServerPdf }));

export async function finishSigning({ env, token, version, caller = null, server = undefined, send = sendOutcome, makePdf = null }) {
  const v = Number(version);
  if (!Number.isInteger(v) || v < 1 || v > 10000) return { status: 400, body: { ok: false } };
  const mine = caller || asCaller(env, token);
  const { data: rec, error } = await mine.rpc('partner_agreement_record', { p_version: v });
  if (error) return { status: error.code === '42501' ? 403 : 502, body: { ok: false } };
  if (!rec?.ok) return { status: 409, body: { ok: false } };
  const srv = server === undefined ? asServer(env) : server;
  if (!srv) return { status: 200, body: { ok: true, pdf: Boolean(rec.pdf_made), emailed: false } };

  const src = await srv.rpc('partner_agreement_pdf_source', { p_signature: rec.id });
  if (src.error || !src.data?.ok) return { status: 200, body: { ok: true, pdf: Boolean(rec.pdf_made), emailed: false } };
  const record = { ...src.data, text: rec.text };

  // The PDF: made once and kept; whichever request kept it first, the kept one is the one emailed.
  let pdf = null;
  if (rec.pdf) pdf = { bytes: Buffer.from(rec.pdf, 'base64'), fileName: rec.pdf_file_name };
  else {
    try {
      const made = makePdf ? await makePdf(record) : await (async () => {
        const { partnerAgreementPdf, makeServerPdf } = await pdfCode();
        return makeServerPdf(partnerAgreementPdf(record, { timeZone: ZONE, business: await businessDetails(env) }));
      })();
      const kept = await srv.rpc('partner_agreement_pdf_keep', { p_signature: rec.id, p_pdf: Buffer.from(made.bytes).toString('base64'), p_file_name: made.fileName });
      if (!kept.error) {
        const again = await mine.rpc('partner_agreement_record', { p_version: v });
        pdf = again.data?.pdf ? { bytes: Buffer.from(again.data.pdf, 'base64'), fileName: again.data.pdf_file_name } : { bytes: made.bytes, fileName: made.fileName };
      }
    } catch { pdf = null; }
  }

  // The two emails, from the live site only, once.
  let emailed = false;
  if (pdf && maySend(env) && canSend(env) && !src.data.emailed) {
    const claimed = await srv.rpc('partner_agreement_emailed', { p_signature: rec.id, p_sent: true });
    if (claimed.data === true) {
      const attachment = { filename: pdf.fileName, content: Buffer.from(pdf.bytes).toString('base64'), content_type: 'application/pdf' };
      const withPdf = (doc) => { const m = emailFrom(doc); return { ...m, attachments: [...(m.attachments || []), attachment] }; };
      const sent = [];
      if (record.partner_email) {
        sent.push(await send(env, { to: record.partner_email, ...withPdf(partnerAgreementSignedEmail({ firstName: record.partner_first, partyName: record.party_name, ownerFirst: record.owner_first || 'Tim' })) }));
      }
      // The owner's portal note (099's coach_event_note; Today and the bell) and the owner's signed copy by email (B136).
      if (record.owner_email) {
        await noteForCoach(srv, { kind: 'other', title: `${record.party_name || record.signed_name || 'A partner'} signed the partner agreement`,
          detail: `Version ${record.version}, signed by ${record.signed_name}, ${signedWhenPlace(record.signed_at, ZONE)}.`, itemKind: 'partner_agreement', item: rec.id }).catch(() => null);
        sent.push(await send(env, { to: record.owner_email, ...withPdf(partnerAgreementSignedForOwnerEmail({
          ownerFirst: record.owner_first, signerName: record.signed_name, partyName: record.party_name, version: record.version, when: signedWhenPlace(record.signed_at, ZONE),
        })) }));
      }
      emailed = sent.includes('sent');
      if (!emailed) await srv.rpc('partner_agreement_emailed', { p_signature: rec.id, p_sent: false });
    }
  }
  return { status: 200, body: { ok: true, pdf: Boolean(pdf), emailed } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false });
  const env = process.env;
  const { url, anon } = supabaseKeys(env);
  const token = callerToken(req);
  if (!url || !anon || !token) return reply(res, 401, { ok: false });
  try {
    const out = await finishSigning({ env, token, version: req.body?.version });
    return reply(res, out.status, out.body);
  } catch {
    return reply(res, 502, { ok: false });
  }
}

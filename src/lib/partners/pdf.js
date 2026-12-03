// A signed partner agreement's PDF (092), for the partner's Settings and Tim's partner page: the one the server kept when
// it was signed, or, before that (the local stand-in has no server), made here from the same signed record.
import { supabase } from '../supabase';
import { shownZone } from '../time/shownZone';

/** A signed version's PDF: the one the server kept, or made here from the same signed record. */
export async function openPartnerPdf(version, coachId = null) {
  const { data, error } = await supabase.rpc('partner_agreement_record', coachId ? { p_version: version, p_coach: coachId } : { p_version: version });
  if (error || !data?.ok) throw error || new Error('not_signed');
  const { savePdfFile } = await import('../pdf/saveFile');
  if (data.pdf) {
    const bytes = Uint8Array.from(globalThis.atob(data.pdf), (c) => c.charCodeAt(0));
    return savePdfFile(bytes, data.pdf_file_name || `Partner agreement, version ${version}.pdf`);
  }
  const [{ partnerAgreementPdf }, { downloadPdf }] = await Promise.all([import('../pdf/docs/partnerAgreement'), import('../pdf/download')]);
  return downloadPdf(partnerAgreementPdf(data, { timeZone: shownZone() }), 'light');
}


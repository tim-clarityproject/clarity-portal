// An invoice's one PDF, kept (B266; NEXT.md 9 Dec 11:22: "store every sent PDF and download that one, as Stripe does").
// Not a server function of its own (a leading underscore): coach-billing's Send and Download and the client's My Account
// › Invoices (agreement-settle's clientMoneyApi) all use it, so the coach, the client and the email have the same file.
//
// Made only here, on the server, from the invoice as kept: its Stripe number, its lines, what a one-off is for, the
// credit notes that lowered it, and (B267) what was settled and given back. Stored in the coach's own folder of
// coach-files (049's rule: <the coach's account id>/…), its path on the invoice (`invoices.pdf_path`, 061/065), so the
// account deletion's file clean-up (082, 087) takes it with the invoice. Stored at Send; when what was settled or given
// back changes, the next Download makes it again, as Stripe's invoice PDF reads "Paid" once it is, and the older file
// is removed so only one is ever kept. An organisation's hours invoice keeps the one PDF it went with (its timesheet
// and evidence pages), made by its own send.
import { shownInvoiceLine, invoiceWhatFor } from '../src/lib/billing/invoiceLine.js';
import { shownInvoiceNumber } from '../src/lib/billing/money.js';
import { pdfLine } from '../src/lib/billing/invoiceLines.js';
import { termsDaysOf } from '../src/lib/billing/dueDate.js';
import { invoicePdfStamp, invoicePdfPath, paidDayOf } from '../src/lib/billing/invoicePdfFile.js';
import { isZone } from '../src/lib/time/index.js';

/** Everything the PDF says, read with the server's key. { input, zone, ownerUserId }. */
export async function invoicePdfInput(server, inv) {
  const [{ data: p }, { data: c }, { data: notes }] = await Promise.all([
    inv.profile_id ? server.from('client_profiles').select('name, email, time_zone').eq('id', inv.profile_id).maybeSingle() : Promise.resolve({ data: null }),
    server.from('coaches').select('user_id, full_name').eq('id', inv.coach_id).maybeSingle(),
    server.from('credit_notes').select('number, kind, amount_minor, created_at').eq('invoice_id', inv.id).order('created_at'),
  ]);
  const zone = isZone(p?.time_zone) ? p.time_zone : isZone(inv.payer_zone) ? inv.payer_zone : 'Europe/London';
  const toOrg = inv.settles_to === 'organisation';
  const kept = notes || [];
  const { businessDetails } = await import('./_agreementPdf.js');
  const input = {
    number: shownInvoiceNumber(inv) || null,
    issuedOn: inv.issued_on || String(inv.sent_at || inv.created_at || '').slice(0, 10),
    dueOn: inv.due_on || inv.issued_on,
    termsDays: termsDaysOf(inv),
    // B266: a one-off's "What is it for?" words are the line under the title, on every copy.
    about: inv.kind === 'one_off' ? invoiceWhatFor(inv) : '',
    orgName: toOrg ? (inv.payer_name || '') : (p?.name || inv.payer_name || ''),
    email: toOrg ? (inv.payer_email || '') : (inv.payer_email || p?.email || ''),
    poNumber: inv.po_number || null,
    coachName: c?.full_name || '',
    lines: (inv.lines || []).map((l) => pdfLine(l, shownInvoiceLine)),
    currency: inv.currency || 'GBP',
    bank: null,
    timesheet: null,
    inPortal: false,
    credits: kept.filter((n) => n.kind === 'lowered').map((n) => ({ number: n.number, amountMinor: Number(n.amount_minor) || 0 })),
    settled: {
      status: inv.status,
      paidMinor: Number(inv.paid_minor) || 0,
      paidOn: paidDayOf(inv, zone),
      refunds: kept.filter((n) => n.kind === 'refund' || n.kind === 'credit').map((n) => ({ amountMinor: Number(n.amount_minor) || 0, on: paidDayOf({ paid_at: n.created_at }, zone) })),
    },
    business: await businessDetails(),
  };
  return { input, zone, ownerUserId: c?.user_id || null, refundedMinor: input.settled.refunds.reduce((a, r) => a + r.amountMinor, 0) };
}

/**
 * The invoice's kept PDF: the stored file while it still says what's true, else made now, stored and its path kept
 * (the older file removed). { bytes, fileName, path, made }. Should storage refuse, the PDF is still made and given,
 * and the next ask tries to keep it again.
 */
export async function keptInvoicePdf(server, inv) {
  if (!shownInvoiceNumber(inv)) { const e = new Error('That invoice isn’t sent yet, so it has no PDF.'); e.status = 409; e.calm = true; throw e; }
  // An organisation's hours invoice: the one PDF it went with (its own send keeps it), as before.
  if (inv.kind === 'org_hours' && inv.pdf_path) {
    const { data } = await server.storage.from('coach-files').download(inv.pdf_path);
    if (data) return { bytes: new Uint8Array(await data.arrayBuffer()), fileName: `Invoice ${shownInvoiceNumber(inv)}.pdf`, path: inv.pdf_path, made: false };
  }
  const { input, zone, ownerUserId, refundedMinor } = await invoicePdfInput(server, inv);
  const path = ownerUserId ? invoicePdfPath(ownerUserId, inv.id, invoicePdfStamp(inv, refundedMinor)) : null;
  if (path && inv.pdf_path === path) {
    const { data } = await server.storage.from('coach-files').download(path).catch(() => ({ data: null }));
    if (data) return { bytes: new Uint8Array(await data.arrayBuffer()), fileName: await storedName(inv, input), path, made: false };
  }
  const { pdfFrom } = await import('./_agreementPdf.js');
  const { invoicePdf } = await import('../src/lib/pdf/docs/invoice.js');
  const made = await pdfFrom(invoicePdf(input), zone);
  if (path) {
    const up = await server.storage.from('coach-files').upload(path, made.bytes, { contentType: 'application/pdf', upsert: true }).catch((e) => ({ error: e }));
    if (!up?.error) {
      const older = inv.pdf_path;
      const { error } = await server.from('invoices').update({ pdf_path: path }).eq('id', inv.id);
      if (!error && older && older !== path && older.startsWith(`${ownerUserId}/invoices/${inv.id}/`)) await server.storage.from('coach-files').remove([older]).catch(() => null);
      if (!error) inv.pdf_path = path;
    }
  }
  return { bytes: made.bytes, fileName: made.fileName, path, made: true };
}

/** The file's name as the template names it (PDF rule 31), without making the PDF again. */
async function storedName(inv, input) {
  const [{ invoicePdf }, { pdfName }] = await Promise.all([import('../src/lib/pdf/docs/invoice.js'), import('../src/lib/pdf/render.js')]);
  return pdfName(invoicePdf(input), 'light').fileName;
}

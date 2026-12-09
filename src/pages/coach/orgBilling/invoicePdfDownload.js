import { ask } from '../../../lib/agreements/askClient';
import { savePdf } from '../../../components/design/pdfSave';

// Download the PDF (B266, B269): the invoice's one kept PDF, made and stored by the server (api/_invoicePdf.js), the
// very file its email carried. The invoice's page and Finances › Invoices' panel both call this, never a copy.
export async function downloadKeptInvoice(invoice, { number = '' } = {}) {
  return savePdf(async () => {
    const answer = await ask('billing', 'invoice_pdf', { invoiceId: invoice.id });
    if (!answer.ok || !answer.pdf) throw new Error(answer.message || 'no pdf');
    return { storedPdf: { bytes: Uint8Array.from(atob(answer.pdf), (ch) => ch.charCodeAt(0)), fileName: answer.fileName || `Invoice ${number}.pdf` } };
  }, 'light');
}

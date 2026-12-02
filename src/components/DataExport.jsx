import { useCallback } from 'react';
import { Button, Chevron, ErrorMessage, Row, Rows } from './design';
import { useDataExport } from '../lib/dataExport/useDataExport';
import { EXPORT_WORDS } from '../lib/dataExport/words';
import './dataExport.css';
import { collectMine, zipOf } from '../lib/dataExport/collect';
import { loadSignedPdf } from '../lib/coaching/agreements';
import { clientAsk, storedPdf } from '../lib/coaching/clientAsk';


/** The status line under a download's row, and Save it now when the email didn't go. */
export function ExportStatus({ state, saveNow, words = EXPORT_WORDS }) {
  if (state === 'idle') return null;
  if (state === 'problem') return <ErrorMessage>{words.problem}</ErrorMessage>;
  return (
    <div className="ds-export" role="status" aria-live="polite">
      {String(words[state] || '').split(/(?<=\.)\s+/).map((line) => <p key={line} className="ds-export-line">{line}</p>)}
      {(state === 'ready' || state === 'unkept') && <Button variant="outline" onClick={saveNow}>Save it now</Button>}
    </div>
  );
}

/** My Account's Download my data: the person's own export. */
export default function DownloadMyData({ userId }) {
  const make = useCallback(async () => {
    const got = await collectMine({
      userId,
      agreementPdf: (v) => loadSignedPdf({ id: v.id, version: v.version }),
      invoicePdf: async (i) => {
        const a = await clientAsk('settle', 'invoice_pdf', { invoiceId: i.id });
        if (!a?.ok) throw new Error('pdf');
        return storedPdf(a, `Invoice ${i.number || ''}.pdf`).storedPdf;
      },
    });
    return zipOf(got);
  }, [userId]);
  const ex = useDataExport(make);
  return (
    <>
      <Rows>
        <Row
          name={EXPORT_WORDS.row}
          sub={EXPORT_WORDS.sub}
          // A row that does something shows it, as every other row here (the Part 5 UI tester).
          value={ex.busy ? 'Preparing' : <Chevron direction="right" />}
          onClick={ex.busy ? undefined : ex.start}
        />
      </Rows>
      <ExportStatus state={ex.state} saveNow={ex.saveNow} />
    </>
  );
}

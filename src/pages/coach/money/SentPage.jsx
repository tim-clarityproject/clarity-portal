import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chevron, Loading, useToast } from '../../../components/design';
import { Card, Empty, Figure, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { sentFacts, sentLabel, sentLead } from '../../../lib/coach/money';
import { whereItIs } from '../../../lib/coach/whereItIs';
import { rowsOf } from '../../../lib/coach/store';
import { clockOfInstant } from '../../../lib/time/index.js';
import { Back, useCoachPortal } from '../parts';
import WhereItIs from './WhereItIs';
import MistakeLine from '../../../components/agreements/MistakeLine';
import { signedPdfProblem } from '../../../lib/agreements/askClient';
import './money.css';

// Sent (Polish 1, Stage C, C2; M28 version 6, "sent": /coach/agreements/:id/sent). Where an agreement or a quote is once
// it has gone: its four statuses (Sent, Opened, Signed, Settled; a quote's Sent and Opened), worked out by run 3's
// agreementStatus (Opened is the coach's only: agreements rule 6), with the reminder line under them; beside them the
// agreement's price, dates and sessions, See it as [name] sees it, and the signed PDF once both have signed.

export default function SentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const p = useCoachPortal();
  const [pdfProblem, setPdfProblem] = useState(null);
  const a = p.agreements.find((x) => x.id === id) || null;
  // One reading with the agreement's own page (cycle 4, B38): whereItIs.
  const where = useMemo(() => whereItIs({ agreement: a, versions: p.agreementVersions, quotes: rowsOf(p.state, 'agreement_quotes'), opens: rowsOf(p.state, 'agreement_link_opens'),
    invoices: p.invoices, clients: p.clients, organisations: p.organisations, reminders: rowsOf(p.state, 'agreement_reminders'), now: new Date(p.now), today: p.todayKey }),
  [a, p.agreementVersions, p.state, p.invoices, p.clients, p.organisations, p.now, p.todayKey]);
  const version = where?.version || null;
  const quote = where?.quote || null;

  if (!a || !version) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the agreement" /></div></div>;
    return (
      <div className="cc-page">
        <div className="cc-col">
          <Back to="Clients" onClick={() => navigate('/coach/clients')} />
          <PageOpening title="Sent" />
          <Empty action={a ? { children: 'Open the agreement', onClick: () => navigate(`/coach/agreements/${a.id}/edit`) } : null}>Nothing has gone from this agreement yet.</Empty>
        </div>
      </div>
    );
  }
  const { client, org, name, first, signed } = where;
  const t = version.terms || {};
  const facts = sentFacts(version, p.todayKey);
  const title = signed ? `Signed by ${first}` : quote ? `Quote sent to ${first}` : `Sent to ${first}`;
  const back = client ? () => navigate(`/coach/clients/${client.id}`) : org ? () => navigate(`/coach/organisations/${org.id}`) : () => navigate('/coach/clients');
  const downloadPdf = async () => {
    setPdfProblem(null);
    try {
      const [{ loadSignedPdf }, { savePdfFile }] = await Promise.all([import('../../../lib/coaching/agreements'), import('../../../lib/pdf/saveFile')]);
      const { bytes, fileName } = signed ? await loadSignedPdf(version) : await sentPdf({ version, agreement: a, clientName: name, clientEmail: client?.email || '' });
      savePdfFile(bytes, fileName);
    } catch { setPdfProblem(signed ? signedPdfProblem() : 'The PDF wasn’t made. Check your connection and try again.'); }
  };

  return (
    <div className="cc-page">
      <div className="cc-col cc-money-page">
        <Back to={name || 'Clients'} onClick={back} />
        <PageOpening label={sentLabel(version, quote)} title={title} line={sentLead({ version, first, quote, clock: (at) => clockOfInstant(at) })} />
        <div className="ds-cols ds-cols--needs-first">
          <div>
            <WhereItIs where={where} />
          </div>
          <div>
            <Card label={quote ? 'The quote' : 'The agreement'}>
              {facts.price && <Figure value={facts.price} unit={facts.unit} />}
              <Rows>
                {facts.gbp && <Row name="In pounds" value={facts.gbp} />}
                {(facts.dates || facts.sessions) && <Row name={facts.dates || t.coaching || 'The coaching'} value={facts.sessions} />}
                <Row name={`See it as ${first} sees it`} value={<Chevron direction="right" />} onClick={() => navigate(`/coach/agreements/${a.id}/preview`)} className="cc-money-go" />
                {/* M28 v6 "sent": the PDF from the moment it goes (as sent, waiting for the client's signature), then as signed. */}
                {!quote && <Row name="Download the PDF" value={<Chevron direction="right" />} onClick={downloadPdf} className="cc-money-go" />}
                {!quote && pdfProblem && <MistakeLine>{pdfProblem}</MistakeLine>}
                {signed && <Row name="Open the agreement’s page" value={<Chevron direction="right" />} onClick={() => navigate(`/coach/agreements/${a.id}`)} className="cc-money-go" />}
              </Rows>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The agreement as it was sent, before the client signs (M28 v6 "sent": Download the PDF): the one agreement PDF
 * (src/lib/pdf/docs/agreement.js) from the version's stored clauses, with the business's own details (068), its
 * signing block still open. Light only (PDF rule 1). Once signed, the kept signed PDF is given instead.
 */
async function sentPdf({ version, agreement, clientName, clientEmail }) {
  const [{ agreementPdf }, { tidyVersion }, { renderPdf }, { loadPdfAssets }, { paperFor }, { businessFacts }] = await Promise.all([
    import('../../../lib/pdf/docs/agreement.js'), import('../../../lib/coaching/agreementRules.js'), import('../../../lib/pdf/render'),
    import('../../../lib/pdf/assets'), import('../../../lib/pdf/paper'), import('../../../lib/pdf/business'),
  ]);
  // The client's email in the parties block, as the approved agreement has it (the UI tester's Q6).
  const terms = { ...(version.terms || {}), clientEmail: version.terms?.clientEmail || clientEmail || '' };
  const tidy = tidyVersion({ ...version, terms, reference: version.reference || agreement?.reference });
  if (!tidy) throw new Error('No version to print.');
  const facts = await businessFacts().catch(() => null);
  // A sponsor's agreement prints as the sponsor signed it, money clauses and all (Stage D, F2).
  const spec = agreementPdf({ version: tidy, clientName, raw: version, business: facts || null, ...(agreement?.kind === 'sponsor' ? { seesMoney: true } : {}) });
  const assets = await loadPdfAssets(spec);
  return renderPdf(spec, { variant: 'light', paper: paperFor({ country: null }), assets });
}

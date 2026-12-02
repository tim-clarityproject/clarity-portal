import { todayIn } from '../../../lib/time/index.js';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import QuotePage from '../../agreementLink/QuotePage';
import { Loading, PageOpening } from '../../../components/design';
import { ClausesCard, PointsCard } from '../../coaching/AgreementParts';
import { readerView } from '../../../lib/coach/agreementBuilder';
import { mainPoints, resolveChoice } from '../../../lib/agreements/clauses';
import { agreementNow, isSigned } from '../../../lib/agreements/duringAgreement';
import '../../coaching/clientAgreement.css';
import { Back } from '../parts';
import { useAgreementDraft } from './builderParts';

// Preview the agreement (Phase 6b run 3, Group B; M28 s-preview; brief items 15 and 16): /coach/agreements/:id/preview.
// The whole agreement as the client will see it: Main points, the contents, every clause in order with each firm rule's
// reason under it (the shared AgreementView, the same the client signs from), up front chosen as it starts. With no
// draft left it shows the newest version as sent.

export default function Preview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const d = useAgreementDraft(id);
  const [search] = useSearchParams();
  const asQuote = search.get('as') === 'quote';
  const version = d.draft || d.versions[0] || null;
  const back = <Back to={d.draft ? 'Does this read right?' : d.party.name || 'Back'} onClick={() => (d.draft ? navigate(`/coach/agreements/${id}/edit?q=check`) : navigate(-1))} />;
  if (!version) return <div className="cc-page"><div className="cc-col">{back}{d.loading ? <Loading label="Loading the agreement" /> : <PageOpening title="The agreement" line="That agreement isn’t here." />}</div></div>;
  // A quote first (fix list 4, item cc): the quote exactly as the client will read it, M29's sections in order.
  if (asQuote) {
    const terms = { ...(version.terms || {}), clientName: version.terms?.clientName || d.party.name || '' };
    const quote = { terms, currency: version.currency || terms.currency, personal_note: version.personal_note || '', coach_first: d.coach?.display_first_name || d.coach?.full_name || terms.coachFirst || '', valid_until: null, state: 'open' };
    return (
      <div className="cc-page">
        <div className="cc-col ab-page">
          {back}
          {/* One title on the page (rule 29z): the quote's own "Your quote" below, as the client reads it. */}
          <p className="cc-quiet ab-quote-says">{`This is the quote ${d.party.first || 'they'} will see, version ${version.version}.`}</p>
        </div>
        <div className="ab-quote-preview"><QuotePage preview={quote} /></div>
      </div>
    );
  }
  const view = d.draft
    ? readerView(version.terms || {}, { standards: d.standards, overrides: version.overrides || {} })
    : sentView(version, d.agreement);
  return (
    <div className="cc-page">
      <div className="cc-col ab-page">
        {back}
        <PageOpening label={`${d.party.name || ''}${d.party.name ? ', ' : ''}version ${version.version}`} title="The agreement" line={`This is what ${d.party.first || 'they'} will see.${d.draft ? ' Paying in full is shown first.' : ''}`} />
        {/* The same cards the client reads from (the UI tester's P13; M28 v6 "sign"): The main points, then The agreement
            with its clauses opening one at a time, each paragraph's reason in a quieter line under it. */}
        <div className="ab-preview-cards">
          <PointsCard points={view.points} />
          <ClausesCard clauses={view.clauses} idPrefix="pv" />
        </div>
        {d.draft && <p className="ab-ask-shown">{`${d.party.first || 'They'} can ask for a change to any clause before signing.`}</p>}
      </div>
    </div>
  );
}


/**
 * A version as it was sent: its stored clauses (the choice made, once signed), never worked out again. Once signed, its
 * Main points show the end it has now, a pause and an early end, as the client reads them (agreementNow; agreements
 * rule 25: the Stage D break-it tester saw the end as signed after a pause).
 */
function sentView(version, agreement) {
  // Before the client has chosen how to settle, both ways, as they read it (Q1).
  const choice = version.settle_choice || 'either';
  const clauses = resolveChoice(version.clauses || [], choice);
  const t = version.terms || {};
  const now = agreement && isSigned(version) ? agreementNow(agreement, t) : null;
  const shown = now?.end && now.end !== t.endsOn ? { ...t, endsOn: now.end } : t;
  return { clauses, points: mainPoints(shown, { choice, clauses, paused: now?.paused || null, endingOn: now?.endingOn || null, today: todayIn() }) };
}
